/** Published 3D characters live in `site_settings.models` ({ items: ModelEntry[] }); files live in the public `media` bucket. */
import { rest } from './supabase-public';
import { accessToken } from './session';
import { uploadMedia } from './media';
import type { AnimRef, MatMaps } from '../scripts/model-viewer';

export type ModelPart = { name: string; url: string };
export type ModelEntry = {
  id: string; title: string; note: string; url: string; thumb: string; tris: number; verts: number; bones: number; textures: number; fileBytes: number; createdAt: string;
  /** Model split into several files (all loaded together). `url` is always parts[0] for old readers. */
  parts?: ModelPart[];
  /** Material names, so textures can be attached later in edit mode. */
  materials?: string[];
  /** Textures per material name. */
  maps?: Record<string, MatMaps>;
  /** Animation files uploaded separately from the model. */
  anims?: AnimRef[];
  /** Compressed picture URL → the original it replaced (kept in storage so it can be put back). */
  originals?: Record<string, string>;
};

/** The same entry with its cover and every texture URL passed through `swap`. */
export function mapPictures(e: ModelEntry, swap: (url: string, key: string) => string): ModelEntry {
  const maps = e.maps && Object.fromEntries(Object.entries(e.maps).map(([mat, m]) => [mat, Object.fromEntries(Object.entries(m).map(([slot, v]) => [slot,
    typeof v === 'string' ? swap(v, slot) : slot === 'packed' && (v as { url?: string }).url ? { ...(v as object), url: swap((v as { url: string }).url, slot) } : v]))])) as ModelEntry['maps'];
  return { ...e, thumb: e.thumb ? swap(e.thumb, 'thumb') : e.thumb, ...(maps ? { maps } : {}) };
}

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

const CHANNEL_SLOT: Record<string, import('../scripts/model-viewer').Slot> = { map: 'diffuse', normalMap: 'normal', roughnessMap: 'roughness', metalnessMap: 'metallic', aoMap: 'ao', emissiveMap: 'emission', clearcoatMap: 'clearcoat', transmissionMap: 'transmission', specularIntensityMap: 'specular', sssMap: 'subsurface' };

/** The textures that are already inside the model are uploaded as files and put into the matching slot of each material
    (Diffuse, Normal, Roughness…), so they show up in the editor's texture boxes ready to be replaced or adjusted. */
async function importEmbeddedMaps(stats: import('../scripts/model-viewer').ModelStats, onProgress?: (what: string, fraction: number) => void, skip = new Set<string>()): Promise<Record<string, MatMaps>> {
  const maps: Record<string, MatMaps> = {};
  const done = new Map<unknown, string>();
  const list = stats.textures.filter((x) => x.source && x.materials.some((m) => !skip.has(m)));
  for (let i = 0; i < list.length; i++) {
    const tx = list[i]; onProgress?.(`Importing textures ${i + 1}/${list.length}`, i / list.length);
    let url = done.get(tx.source);
    if (!url) {
      try {
        const c = document.createElement('canvas'); c.width = tx.width; c.height = tx.height;
        c.getContext('2d')!.drawImage(tx.source as CanvasImageSource, 0, 0, c.width, c.height);
        const blob: Blob | null = await new Promise((r) => c.toBlob(r, 'image/webp', 0.92));
        if (!blob) continue;
        url = await uploadMedia(new File([blob], `${tx.id || 'tex'}.webp`, { type: 'image/webp' }), 'models');
        done.set(tx.source, url);
      } catch { continue; }   // an unreadable texture simply stays embedded in the model
    }
    const packed = ['aoMap', 'roughnessMap', 'metalnessMap'].filter((k) => tx.slots.includes(k as never));
    for (const mat of tx.materials.filter((m) => !skip.has(m))) {
      const m = (maps[mat] ??= {});
      if (packed.length >= 2) m.packed = { url, r: tx.slots.includes('aoMap' as never) ? 'ao' : 'none', g: tx.slots.includes('roughnessMap' as never) ? 'roughness' : 'none', b: tx.slots.includes('metalnessMap' as never) ? 'metallic' : 'none' };
      else for (const ch of tx.slots) { const slot = CHANNEL_SLOT[ch]; if (slot && !m[slot]) m[slot] = url; }
    }
  }
  return maps;
}

type Progress = (what: string, fraction: number) => void;

/** Shrinks textures (WebP, max 2048 px) and packs geometry before the size check and upload. */
async function prepare(files: File[], onProgress?: Progress): Promise<File[]> {
  const out: File[] = [];
  for (const file of files) {
    onProgress?.(`Optimising ${file.name}`, 0);
    const result = await optimizeGlb(file, { onProgress: (f) => onProgress?.(`Optimising ${file.name}`, f) });
    onProgress?.(`Packing ${file.name}`, 0);
    out.push((await packGlb(result.file, { onProgress: (f) => onProgress?.(`Packing ${file.name}`, f) })).file);
  }
  const big = out.find((f) => f.size > MAX_BYTES);
  if (big) throw new Error(`"${big.name}" is over 50 MB (Supabase Free limit). Split the model into parts and upload them as a .zip.`);
  return out;
}

async function uploadParts(files: File[], onProgress?: Progress): Promise<ModelPart[]> {
  const parts: ModelPart[] = [];
  for (let i = 0; i < files.length; i++) parts.push({ name: files[i].name, url: await uploadMedia(files[i], 'models', (f) => onProgress?.(`${files.length > 1 ? `${i + 1}/${files.length} ` : ''}${files[i].name.replace(/^.*\./, '').toUpperCase()}`, f)) });
  return parts;
}

/** Measures the model, renders a cover image, uploads the part files + cover, and prepends the entry. */
export async function publishModel(files: File[], meta: { title: string; note: string }, opts: { viewer?: Viewer | null; onProgress?: Progress } = {}): Promise<ModelEntry[]> {
  files = await prepare(files, opts.onProgress);
  const { stats, thumb, materials, maps } = await withViewer(files, async (v) => {
    let maps: Record<string, MatMaps> = {};
    try { maps = await importEmbeddedMaps(v.stats!, opts.onProgress); } catch { /* optional: the textures stay inside the model */ }   // while the viewer still holds the images
    return { stats: v.stats!, thumb: await v.thumbnail(), materials: v.materialNames(), maps };
  }, opts.viewer);
  const parts = await uploadParts(files, opts.onProgress);
  const thumbUrl = await uploadMedia(new File([thumb], 'thumb.jpg', { type: 'image/jpeg' }), 'models');
  const items = await fetchModels(true);
  const entry: ModelEntry = { id: Date.now().toString(36), title: meta.title, note: meta.note, url: parts[0].url, parts, thumb: thumbUrl, tris: stats.tris, verts: stats.verts, bones: stats.bones, textures: stats.textures.length, fileBytes: files.reduce((a, f) => a + f.size, 0), createdAt: new Date().toISOString(), materials, maps };
  const next = [entry, ...items];
  await saveModels(next);
  return next;
}

/** New files for an existing entry. Name, note, cover, animations and the textures set per material name are kept;
    `lost` lists materials that had textures but are not in the new file (their settings stay stored). */
export async function replaceModelFiles(entry: ModelEntry, files: File[], opts: { onProgress?: Progress } = {}): Promise<{ patch: (e: ModelEntry) => ModelEntry; lost: string[] }> {
  files = await prepare(files, opts.onProgress);
  const kept = entry.maps ?? {};
  const textured = Object.keys(kept).filter((m) => Object.keys(kept[m]).length);
  const { stats, materials, maps } = await withViewer(files, async (v) => {
    let maps: Record<string, MatMaps> = {};
    try { maps = await importEmbeddedMaps(v.stats!, opts.onProgress, new Set(textured)); } catch { /* optional */ }
    return { stats: v.stats!, materials: v.materialNames(), maps };
  });
  const parts = await uploadParts(files, opts.onProgress);
  return {
    lost: textured.filter((m) => !materials.includes(m)),
    patch: (e) => ({ ...e, url: parts[0].url, parts, tris: stats.tris, verts: stats.verts, bones: stats.bones, textures: stats.textures.length, fileBytes: files.reduce((a, f) => a + f.size, 0), materials, maps: { ...maps, ...(e.maps ?? {}) } }),
  };
}

/** Re-renders the cover image with the uploaded textures applied, and refreshes the stats. */
export async function renderCover(entry: ModelEntry): Promise<ModelEntry> {
  return withViewer(partsOf(entry), async (v) => {
    const stats = await v.applyMaps(entry.maps ?? {});
    const thumb = await uploadMedia(new File([await v.thumbnail()], 'thumb.jpg', { type: 'image/jpeg' }), 'models');
    return { ...entry, thumb, textures: stats.textures.length };
  });
}
