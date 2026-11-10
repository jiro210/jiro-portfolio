/** Shared admin session (Supabase Auth, email + password). Only the public key is used here. */
import { SUPABASE_KEY, SUPABASE_URL } from './supabase-public';

export type Session = { access_token: string; refresh_token: string; expires_at: number; user: { email?: string } };
export const SESSION_KEY = 'jiro-admin-session';

export const readSession = (): Session | null => { try { return JSON.parse(localStorage.getItem(SESSION_KEY) ?? 'null'); } catch { return null; } };
export const writeSession = (value: Session | null) => { try { value ? localStorage.setItem(SESSION_KEY, JSON.stringify(value)) : localStorage.removeItem(SESSION_KEY); } catch { /* storage blocked */ } };

export async function authCall(path: string, body: unknown): Promise<any> {
  const response = await fetch(`${SUPABASE_URL}/auth/v1/${path}`, { method: 'POST', headers: { apikey: SUPABASE_KEY, 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data.error_description || data.msg || data.message || `Error ${response.status}`);
  return data;
}
export const toSession = (data: any): Session => ({ access_token: data.access_token, refresh_token: data.refresh_token, expires_at: Math.floor(Date.now() / 1000) + (data.expires_in ?? 3600), user: data.user ?? { email: '' } });

/** A valid access token, refreshed when it is about to expire. */
export async function accessToken(): Promise<string> {
  let session = readSession();
  if (!session) throw new Error('Not signed in');
  if (session.expires_at - 60 < Date.now() / 1000) {
    session = toSession(await authCall('token?grant_type=refresh_token', { refresh_token: session.refresh_token }));
    writeSession(session);
  }
  return session.access_token;
}
