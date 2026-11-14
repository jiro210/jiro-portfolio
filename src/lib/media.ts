/** Uploads to the public Supabase Storage bucket `media` (admin-only write via RLS). Big files use resumable (TUS) chunks. */
import * as tus from 'tus-js-client';
import { SUPABASE_KEY, SUPABASE_URL } from './supabase-public';
import { accessToken } from './session';

const safe = (name: string) => name.toLowerCase().replace(/[^a-z0-9.]+/g, '-').replace(/^-+|-+$/g, '').slice(-60) || 'file';
const SMALL = 6 * 1024 * 1024;

const friendly = (msg: string) =>
  /413|maximum allowed size|too large|exceeded/i.test(msg)
    ? 'File is larger than your Supabase storage limit (Free plan: 50 MB per file). Upgrade to Pro and raise the limit, or host the model elsewhere and paste its link.'
    : msg;

export async function uploadMedia(file: File, folder = 'uploads', onProgress?: (fraction: number) => void): Promise<string> {
  const path = `${folder}/${Date.now().toString(36)}-${safe(file.name)}`;
  const publicUrl = `${SUPABASE_URL}/storage/v1/object/public/media/${path}`;
  const type = file.type || 'application/octet-stream';
  if (file.size <= SMALL) {
    const response = await fetch(`${SUPABASE_URL}/storage/v1/object/media/${path}`, {
      method: 'POST',
      headers: { apikey: SUPABASE_KEY, Authorization: `Bearer ${await accessToken()}`, 'Content-Type': type, 'x-upsert': 'false', 'cache-control': 'max-age=31536000' },
      body: file,
    });
    if (!response.ok) throw new Error(friendly(`Upload failed (${response.status}): ${(await response.text()).slice(0, 160)}`));
    onProgress?.(1);
    return publicUrl;
  }
  const token = await accessToken();
  await new Promise<void>((resolve, reject) => {
    const upload = new tus.Upload(file, {
      endpoint: `${SUPABASE_URL}/storage/v1/upload/resumable`,
      retryDelays: [0, 3000, 5000, 10000, 20000],
      headers: { authorization: `Bearer ${token}`, apikey: SUPABASE_KEY, 'x-upsert': 'false' },
      uploadDataDuringCreation: true,
      removeFingerprintOnSuccess: true,
      metadata: { bucketName: 'media', objectName: path, contentType: type, cacheControl: 'max-age=31536000' },
      chunkSize: SMALL,
      // long uploads can outlive the first access token
      onBeforeRequest: async (req) => { req.setHeader('authorization', `Bearer ${await accessToken()}`); },
      onError: (e) => reject(new Error(friendly(`Upload failed: ${e.message}`))),
      onProgress: (sent, total) => onProgress?.(total ? sent / total : 0),
      onSuccess: () => resolve(),
    });
    upload.start();
  });
  return publicUrl;
}

export const kindOf = (url: string): 'video' | 'model' | 'image' => (/\.(mp4|webm|mov|m4v)(\?|$)/i.test(url) ? 'video' : /\.(glb|gltf|fbx)(\?|$)/i.test(url) ? 'model' : 'image');
