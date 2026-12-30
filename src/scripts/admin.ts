/**
 * Admin dashboard. Sign-in uses Supabase Auth (email + password); every write goes through
 * Row Level Security, so only accounts listed in `public.admins` can change anything.
 * No secret keys live in this file — only the public, browser-safe key.
 */
import { SUPABASE_KEY, SUPABASE_URL, rest } from '../lib/supabase-public';
import { localizedPath } from '../lib/localized-path';

type Session = { access_token: string; refresh_token: string; expires_at: number; user: { email?: string } };
const STORE = 'jiro-admin-session';
const $ = <T extends HTMLElement = HTMLElement>(selector: string) => document.querySelector<T>(selector)!;
const all = <T extends HTMLElement = HTMLElement>(selector: string) => [...document.querySelectorAll<T>(selector)];

let session: Session | null = null;
const readStore = (): Session | null => { try { return JSON.parse(localStorage.getItem(STORE) ?? 'null'); } catch { return null; } };
const writeStore = (value: Session | null) => { try { value ? localStorage.setItem(STORE, JSON.stringify(value)) : localStorage.removeItem(STORE); } catch { /* storage blocked */ } };

async function auth(path: string, body: unknown): Promise<any> {
  const response = await fetch(`${SUPABASE_URL}/auth/v1/${path}`, { method: 'POST', headers: { apikey: SUPABASE_KEY, 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data.error_description || data.msg || data.message || `Error ${response.status}`);
  return data;
}
const keep = (data: any): Session => ({ access_token: data.access_token, refresh_token: data.refresh_token, expires_at: Math.floor(Date.now() / 1000) + (data.expires_in ?? 3600), user: data.user ?? { email: '' } });

async function token(): Promise<string> {
  if (!session) throw new Error('Not signed in');
  if (session.expires_at - 60 < Date.now() / 1000) {
    session = keep(await auth('token?grant_type=refresh_token', { refresh_token: session.refresh_token }));
    writeStore(session);
  }
  return session.access_token;
}
const db = async <T,>(path: string, options: { method?: string; body?: unknown; prefer?: string } = {}) => rest<T>(path, { ...options, token: await token() });

/* ── UI helpers ── */
const status = (name: string, text: string, error = false) => {
  const el = $(`[data-status="${name}"]`);
  el.textContent = text;
  el.classList.toggle('is-error', error);
  if (text && !error) window.setTimeout(() => { if (el.textContent === text) el.textContent = ''; }, 3500);
};
const show = (signedIn: boolean) => { $('[data-admin-login]').hidden = signedIn; $('[data-admin-app]').hidden = !signedIn; $('[data-admin-boot]').hidden = true; };

async function saveSetting(key: string, value: unknown, name: string) {
  status(name, 'Saving…');
  try {
    await db('site_settings?on_conflict=key', { method: 'POST', body: { key, value, updated_at: new Date().toISOString() }, prefer: 'resolution=merge-duplicates,return=minimal' });
    status(name, 'Saved. Refresh your site to see it.');
  } catch (error) {
    status(name, `Could not save: ${(error as Error).message}`, true);
  }
}

/* ── Pricing ── */
function fillPricing(value: any) {
  for (const input of all<HTMLInputElement>('[data-price-input]')) input.value = value?.services?.[input.dataset.priceInput!]?.price ?? '';
}
$('[data-save="pricing"]').addEventListener('click', () => {
  const services: Record<string, { price: string }> = {};
  for (const input of all<HTMLInputElement>('[data-price-input]')) services[input.dataset.priceInput!] = { price: input.value.trim() };
  void saveSetting('pricing', { services }, 'pricing');
});

/* ── Works ── */
type Work = { title: string; category: string; image: string; video: string; description: string; links: string };
/** Links are typed one per line as "Label | https://…" and stored as a list. */
const linksToText = (links: any) => (Array.isArray(links) ? links.map((l: any) => `${l.label ?? ''} | ${l.url ?? ''}`).join('\n') : '');
const textToLinks = (text: string) => text.split('\n').map((line) => line.trim()).filter(Boolean).map((line) => {
  const [a, ...rest] = line.split('|');
  const url = (rest.length ? rest.join('|') : a).trim();
  return { label: rest.length ? a.trim() : '', url };
}).filter((l) => /^(https?:\/\/|mailto:)/i.test(l.url));
let works: Work[] = [];
function renderWorks() {
  const list = $('[data-works-list]');
  list.replaceChildren(...works.map((work, index) => {
    const box = document.createElement('div');
    box.className = 'admin-work';
    const bar = document.createElement('div');
    bar.className = 'admin-work__bar';
    const label = document.createElement('span');
    label.textContent = `Work ${index + 1}`;
    const buttons = document.createElement('span');
    const mk = (text: string, fn: () => void) => { const b = document.createElement('button'); b.type = 'button'; b.textContent = text; b.addEventListener('click', fn); return b; };
    buttons.append(
      mk('↑', () => { if (index > 0) { [works[index - 1], works[index]] = [works[index], works[index - 1]]; renderWorks(); } }),
      mk('↓', () => { if (index < works.length - 1) { [works[index + 1], works[index]] = [works[index], works[index + 1]]; renderWorks(); } }),
      mk('Remove', () => { works.splice(index, 1); renderWorks(); }),
    );
    bar.append(label, buttons);
    const grid = document.createElement('div');
    grid.className = 'admin-work__grid';
    const field = (name: keyof Work, text: string, opts: { type?: string; area?: boolean; hint?: string; max?: number } = {}) => {
      const l = document.createElement('label');
      l.textContent = text;
      if (opts.area) l.classList.add('is-wide');
      const i = opts.area ? document.createElement('textarea') : document.createElement('input');
      if (!opts.area) (i as HTMLInputElement).type = opts.type ?? 'text';
      else (i as HTMLTextAreaElement).rows = name === 'links' ? 3 : 4;
      i.value = work[name];
      i.maxLength = opts.max ?? 200;
      if (opts.hint) i.placeholder = opts.hint;
      i.addEventListener('input', () => { work[name] = i.value; });
      l.append(i);
      return l;
    };
    grid.append(
      field('title', 'Title (shown on the card)'),
      field('category', 'Category'),
      field('image', 'Image link (cover, also used as the video poster)', { type: 'url' }),
      field('video', 'Video link (optional: YouTube, Vimeo or .mp4)', { type: 'url' }),
      field('description', 'Description (shown when the work is opened — you can write several lines)', { area: true, max: 2000 }),
      field('links', 'Links — one per line, like:  Behance | https://behance.net/…', { area: true, max: 1500, hint: 'Label | https://…' }),
    );
    box.append(bar, grid);
    return box;
  }));
}
$('[data-add-work]').addEventListener('click', () => { if (works.length < 24) { works.push({ title: '', category: '', image: '', video: '', description: '', links: '' }); renderWorks(); } });
$('[data-save="works"]').addEventListener('click', () => void saveSetting('works', { items: works.filter((w) => w.title.trim()).map((w) => ({ title: w.title.trim(), category: w.category.trim(), image: w.image.trim(), video: w.video.trim(), description: w.description.trim(), links: textToLinks(w.links) })) }, 'works'));

/* ── Character ── */
function fillCharacter(value: any) {
  for (const input of all<HTMLInputElement>('[data-section-image]')) input.value = value?.sectionImages?.[input.dataset.sectionImage!] ?? '';
  $<HTMLInputElement>('[data-model-url]').value = value?.modelUrl ?? '';
  for (const input of all<HTMLInputElement>('[data-anim]')) input.value = value?.animations?.[input.dataset.anim!] ?? '';
}
$('[data-save="character"]').addEventListener('click', () => {
  const sectionImages: Record<string, string> = {};
  for (const input of all<HTMLInputElement>('[data-section-image]')) if (input.value.trim()) sectionImages[input.dataset.sectionImage!] = input.value.trim();
  const animations: Record<string, string> = {};
  for (const input of all<HTMLInputElement>('[data-anim]')) if (input.value.trim()) animations[input.dataset.anim!] = input.value.trim();
  void saveSetting('character', { sectionImages, modelUrl: $<HTMLInputElement>('[data-model-url]').value.trim(), animations }, 'character');
});

/* ── Messages ── */
async function loadMessages() {
  const box = $('[data-messages]');
  try {
    const rows = await db<{ id: string; name: string; contact: string | null; message: string; created_at: string }[]>('inquiries?select=*&order=created_at.desc&limit=50');
    box.replaceChildren(...(rows.length ? rows : []).map((row) => {
      const item = document.createElement('article');
      item.className = 'admin-message';
      const name = document.createElement('b'); name.textContent = row.name;
      const meta = document.createElement('small'); meta.textContent = `${row.contact ?? ''} · ${new Date(row.created_at).toLocaleString()}`;
      const text = document.createElement('p'); text.textContent = row.message;
      const del = document.createElement('button'); del.type = 'button'; del.textContent = 'Delete';
      del.addEventListener('click', async () => { await db(`inquiries?id=eq.${row.id}`, { method: 'DELETE' }); item.remove(); });
      item.append(name, meta, text, del);
      return item;
    }));
    if (!rows.length) box.textContent = 'No messages yet.';
  } catch (error) {
    status('messages', `Could not load: ${(error as Error).message}`, true);
  }
}
$('[data-refresh-messages]').addEventListener('click', () => void loadMessages());

/* ── Tabs ── */
for (const tab of all('[data-tab]')) tab.addEventListener('click', () => {
  for (const other of all('[data-tab]')) other.setAttribute('aria-selected', String(other === tab));
  for (const panel of all('[data-panel]')) panel.hidden = panel.dataset.panel !== tab.dataset.tab;
  if (tab.dataset.tab === 'messages') void loadMessages();
});

/* ── Session ── */
async function enter() {
  $('[data-admin-email]').textContent = session?.user?.email ?? '';
  const admins = await db<{ user_id: string }[]>('admins?select=user_id');
  if (!admins.length) throw new Error('This account is not an admin. Ask the site owner to grant access.');
  const query = new URLSearchParams(location.search);
  const tab = query.get('tab');
  // The visual editor (the public page itself) is the main admin: go straight there, never paint the old table dashboard first.
  if (!query.has('legacy')) { location.replace(localizedPath(tab === 'gallery' ? '/gallery?edit=1' : tab === 'music' ? '/?edit=1&tab=music' : tab === 'story' ? '/?edit=1&tab=story' : '/?edit=1', query.get('lang') === 'vi' ? 'vi' : 'en')); return; }
  const rows = await db<{ key: string; value: any }[]>('site_settings?select=key,value');
  const settings = Object.fromEntries(rows.map((r) => [r.key, r.value]));
  fillPricing(settings.pricing);
  works = Array.isArray(settings.works?.items) ? settings.works.items.map((w: any) => ({ title: w.title ?? '', category: w.category ?? '', image: w.image ?? '', video: w.video ?? '', description: w.description ?? '', links: linksToText(w.links) })) : [];
  renderWorks();
  fillCharacter(settings.character);
  show(true);
}
const loginError = (text: string) => { const el = $('[data-login-error]'); el.textContent = text; el.hidden = !text; };

$<HTMLFormElement>('[data-login-form]').addEventListener('submit', async (event) => {
  event.preventDefault();
  loginError('');
  const form = new FormData(event.currentTarget as HTMLFormElement);
  const button = (event.currentTarget as HTMLFormElement).querySelector('button')!;
  button.disabled = true;
  try {
    session = keep(await auth('token?grant_type=password', { email: String(form.get('email')).trim(), password: String(form.get('password')) }));
    writeStore(session);
    $('[data-admin-login]').hidden = true; $('[data-admin-boot]').hidden = false;
    await enter();
  } catch (error) {
    session = null;
    writeStore(null);
    show(false);
    loginError((error as Error).message);
  } finally {
    button.disabled = false;
  }
});
$('[data-logout]').addEventListener('click', () => { session = null; writeStore(null); show(false); });

session = readStore();
if (session) { $('[data-admin-login]').hidden = true; $('[data-admin-boot]').hidden = false; }   // a saved session: no login form flash while it is checked
else $('[data-admin-boot]').hidden = true;
if (session) enter().catch(() => { session = null; writeStore(null); show(false); });
