/** Published 3D characters live in `site_settings.models` ({ items: ModelEntry[] }); files live in the public `media` bucket. */
import { rest } from './supabase-public';
import { accessToken } from './session';
import { uploadMedia } from './media';

export type ModelEntry = { id: string; title: string; note: string; url: string; thumb: string; tris: number; verts: number; bones: number; textures: number; fileBytes: number; createdAt: string };

export const validEntry = (e: any): e is ModelEntry => !!e && typeof e.id === 'string' && typeof e.url === 'string' && /^https:\/\//.test(e.url);

export async function fetchModels(authed = false): Promise<ModelEntry[]> {
  const rows = await rest<{ value: any }[]>('site_settings?select=value&key=eq.models', { token: authed ? await accessToken() : undefined, signal: AbortSignal.timeout(8000) });
  const items = rows?.[0]?.value?.items;
  return Array.isArray(items) ? items.filter(validEntry) : [];
}

export async function saveModels(items: ModelEntry[]): Promise<void> {
  await rest('site_settings?on_conflict=key', { method: 'POST', token: await accessToken(), prefer: 'resolution=merge-duplicates,return=minimal', body: { key: 'models', value: { items }, updated_at: new Date().toISOString() } });
}

type Viewer = import('../scripts/model-viewer').ModelViewer;
/** Measures + renders a thumbnail (using `viewer` when the caller already has the model open, otherwise an off-screen one), uploads both files, and prepends the entry to the list. */
export async function publishModel(file: File, meta: { title: string; note: string }, opts: { viewer?: Viewer | null; onProgress?: (what: string, fraction: number) => void } = {}): Promise<ModelEntry[]> {
  let viewer = opts.viewer ?? null, temp: HTMLElement | null = null;
  try {
    if (!viewer) {
      const { ModelViewer } = await import('../scripts/model-viewer');
      temp = document.createElement('div'); temp.style.cssText = 'position:fixed;left:-9999px;top:0;width:640px;height:800px;pointer-events:none';
      document.body.append(temp); viewer = new ModelViewer(temp); await viewer.load(file);
    }
    const stats = viewer.stats!; const thumb = await viewer.thumbnail();
    const url = await uploadMedia(file, 'models', (f) => opts.onProgress?.('GLB', f));
    const thumbUrl = await uploadMedia(new File([thumb], 'thumb.jpg', { type: 'image/jpeg' }), 'models');
    const items = await fetchModels(true);
    const entry: ModelEntry = { id: Date.now().toString(36), title: meta.title, note: meta.note, url, thumb: thumbUrl, tris: stats.tris, verts: stats.verts, bones: stats.bones, textures: stats.textures.length, fileBytes: file.size, createdAt: new Date().toISOString() };
    const next = [entry, ...items];
    await saveModels(next);
    return next;
  } finally { if (temp) { viewer?.dispose(); temp.remove(); } }
}
