/**
 * Public (browser-safe) Supabase settings. The publishable key is designed to be public:
 * what it can do is limited by Row Level Security in the database.
 * NEVER put a service_role / secret key in this file or anywhere in the frontend.
 */
export const SUPABASE_URL: string = import.meta.env.PUBLIC_SUPABASE_URL ?? 'https://oxaahlpurfexwmpzepkz.supabase.co';
export const SUPABASE_KEY: string = import.meta.env.PUBLIC_SUPABASE_PUBLISHABLE_KEY ?? 'sb_publishable_4SL4HFl0x52J_5v-up0-TA_rcvKXsnf';

export type RestOptions = { method?: string; body?: unknown; token?: string | null; prefer?: string; signal?: AbortSignal };

/** Minimal PostgREST helper (no extra dependency). */
export async function rest<T = unknown>(path: string, options: RestOptions = {}): Promise<T> {
  const response = await fetch(`${SUPABASE_URL}/rest/v1/${path}`, {
    method: options.method ?? 'GET',
    signal: options.signal,
    headers: {
      apikey: SUPABASE_KEY,
      'Content-Type': 'application/json',
      ...(options.token ? { Authorization: `Bearer ${options.token}` } : {}),
      ...(options.prefer ? { Prefer: options.prefer } : {}),
    },
    body: options.body === undefined ? undefined : JSON.stringify(options.body),
  });
  if (!response.ok) throw new Error(`${response.status} ${(await response.text()).slice(0, 200)}`);
  const text = await response.text();
  return (text ? JSON.parse(text) : null) as T;
}
