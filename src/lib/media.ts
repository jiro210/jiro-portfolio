/** Uploads to the public Supabase Storage bucket `media` (admin-only write via RLS). */
import { SUPABASE_KEY, SUPABASE_URL } from './supabase-public';
import { accessToken } from './session';

const safe = (name: string) => name.toLowerCase().replace(/[^a-z0-9.]+/g, '-').replace(/^-+|-+$/g, '').slice(-60) || 'file';

const friendly = (status: number, text: string) =>
  status === 413 || /maximum allowed size|too large|exceeded/i.test(text)
    ? 'File is larger than your Supabase storage limit (Free plan: 50 MB per file).'
    : `Upload failed (${status}): ${text.slice(0, 160)}`;

/** One POST per file with real progress (XHR). Files bigger than the plan allows are split into parts by the model importer. */
export async function uploadMedia(file: File, folder = 'uploads', onProgress?: (fraction: number) => void): Promise<string> {
  const path = `${folder}/${Date.now().toString(36)}-${safe(file.name)}`;
  const type = file.type || 'application/octet-stream';
  let lastError = new Error('Upload failed');
  for (let attempt = 0; attempt < 3; attempt++) {
    const token = await accessToken();
    try {
      await new Promise<void>((resolve, reject) => {
        const xhr = new XMLHttpRequest();
        xhr.open('POST', `${SUPABASE_URL}/storage/v1/object/media/${path}`);
        xhr.setRequestHeader('apikey', SUPABASE_KEY);
        xhr.setRequestHeader('Authorization', `Bearer ${token}`);
        xhr.setRequestHeader('Content-Type', type);
        xhr.setRequestHeader('x-upsert', 'false');
        xhr.setRequestHeader('cache-control', 'max-age=31536000');
        xhr.upload.onprogress = (e) => { if (e.lengthComputable) onProgress?.(e.loaded / e.total); };
        // 409 on a retry means the earlier attempt actually finished (the object is atomic), so it counts as done
        xhr.onload = () => (xhr.status >= 200 && xhr.status < 300 || (attempt > 0 && xhr.status === 409) ? resolve() : reject(Object.assign(new Error(friendly(xhr.status, xhr.responseText)), { fatal: xhr.status < 500 })));
        xhr.onerror = () => reject(new Error('Network error while uploading'));
        xhr.ontimeout = () => reject(new Error('Upload timed out'));
        xhr.send(file);
      });
      onProgress?.(1);
      return `${SUPABASE_URL}/storage/v1/object/public/media/${path}`;
    } catch (e) {
      lastError = e as Error;
      if ((e as { fatal?: boolean }).fatal) throw lastError;
      await new Promise((r) => setTimeout(r, 1500 * (attempt + 1)));
    }
  }
  throw lastError;
}

export const kindOf = (url: string): 'video' | 'model' | 'image' => (/\.(mp4|webm|mov|m4v)(\?|$)/i.test(url) ? 'video' : /\.(glb|gltf|fbx)(\?|$)/i.test(url) ? 'model' : 'image');
