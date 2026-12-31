/** Finds and deletes files in the `media` bucket that no saved setting of the site points to (admin only, via RLS). */
import { SUPABASE_KEY, SUPABASE_URL, rest } from './supabase-public';
import { accessToken } from './session';

export type StoredFile = { path: string; size: number };

async function storage<T>(url: string, method: string, body: unknown): Promise<T> {
  const res = await fetch(`${SUPABASE_URL}/storage/v1/${url}`, { method, headers: { apikey: SUPABASE_KEY, Authorization: `Bearer ${await accessToken()}`, 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  if (!res.ok) throw new Error(`${res.status} ${(await res.text()).slice(0, 160)}`);
  return res.json() as Promise<T>;
}

type Listed = { name: string; id: string | null; created_at?: string; metadata?: { size?: number } | null };
const PAGE = 1000;

async function listAll(prefix = ''): Promise<(StoredFile & { created: number })[]> {
  const out: (StoredFile & { created: number })[] = [];
  for (let offset = 0; ; offset += PAGE) {
    const rows = await storage<Listed[]>('object/list/media', 'POST', { prefix, limit: PAGE, offset, sortBy: { column: 'name', order: 'asc' } });
    for (const r of rows) {
      const path = prefix ? `${prefix}/${r.name}` : r.name;
      if (!r.id) out.push(...(await listAll(path)));   // a folder
      else out.push({ path, size: r.metadata?.size ?? 0, created: Date.parse(r.created_at ?? '') || 0 });
    }
    if (rows.length < PAGE) return out;
  }
}

/** `alsoKeep` = text holding edits that are not saved yet. Originals kept by "compress old textures" count as unused. */
export async function findUnused(alsoKeep = ''): Promise<StoredFile[]> {
  const files = await listAll();
  const rows = await rest<{ key: string; value: any }[]>('site_settings?select=key,value', { token: await accessToken() });
  // never delete anything on the strength of an empty answer
  if (!rows?.some((r) => r.key === 'layout') || !rows.some((r) => r.key === 'models')) throw new Error('Could not read the site settings, nothing was deleted.');
  const used = JSON.stringify(rows, (key, value) => (key === 'originals' ? undefined : value)) + alsoKeep;
  const fresh = Date.now() - 10 * 60_000;   // may still be on its way into the settings
  return files.filter((f) => {
    const name = f.path.split('/').pop()!;
    return f.created < fresh && !used.includes(name) && !used.includes(encodeURIComponent(name));
  }).map(({ path, size }) => ({ path, size }));
}

/** Returns the paths that were really deleted. */
export async function deleteFiles(paths: string[]): Promise<string[]> {
  const done: string[] = [];
  for (let i = 0; i < paths.length; i += 100) {
    const rows = await storage<{ name: string }[]>('object/media', 'DELETE', { prefixes: paths.slice(i, i + 100) });
    done.push(...rows.map((r) => r.name));
  }
  return done;
}
