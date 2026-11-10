/** Uploads to the public Supabase Storage bucket `media` (admin-only write via RLS). */
import { SUPABASE_KEY, SUPABASE_URL } from './supabase-public';
import { accessToken } from './session';

const safe = (name: string) => name.toLowerCase().replace(/[^a-z0-9.]+/g, '-').replace(/^-+|-+$/g, '').slice(-60) || 'file';

export async function uploadMedia(file: File, folder = 'uploads'): Promise<string> {
  if (file.size > 50 * 1024 * 1024) throw new Error('File is larger than 50 MB');
  const path = `${folder}/${Date.now().toString(36)}-${safe(file.name)}`;
  const response = await fetch(`${SUPABASE_URL}/storage/v1/object/media/${path}`, {
    method: 'POST',
    headers: { apikey: SUPABASE_KEY, Authorization: `Bearer ${await accessToken()}`, 'Content-Type': file.type || 'application/octet-stream', 'x-upsert': 'false' },
    body: file,
  });
  if (!response.ok) throw new Error(`Upload failed (${response.status}): ${(await response.text()).slice(0, 160)}`);
  return `${SUPABASE_URL}/storage/v1/object/public/media/${path}`;
}

export const kindOf = (url: string): 'video' | 'model' | 'image' => (/\.(mp4|webm|mov|m4v)(\?|$)/i.test(url) ? 'video' : /\.(glb|gltf)(\?|$)/i.test(url) ? 'model' : 'image');
