/** Big files are stored as several ≤ 40 MB parts (Supabase Free allows 50 MB per file) and joined again in the visitor's browser. */
export const PART_SIZE = 40 * 1024 * 1024;

/** Parts are also kept in the browser's Cache Storage, so a returning visitor doesn't download ~300 MB again. */
const CACHE = 'jiro-model-parts-v1';
const openCache = async () => { try { return 'caches' in self ? await caches.open(CACHE) : null; } catch { return null; } };
export async function pruneModelCache(keep: string[]) {
  const c = await openCache(); if (!c) return;
  const ok = new Set(keep);
  for (const r of await c.keys()) if (!ok.has(r.url)) void c.delete(r);
}

async function fetchPart(url: string, tick: (bytes: number) => void): Promise<Uint8Array[]> {
  let lastError: unknown;
  const cache = await openCache();
  try {
    const hit = await cache?.match(url);
    if (hit?.ok) { const buf = new Uint8Array(await hit.arrayBuffer()); tick(buf.length); return [buf]; }
  } catch { /* fall through to the network */ }
  for (let attempt = 0; attempt < 3; attempt++) {
    const chunks: Uint8Array[] = [];
    let got = 0;
    try {
      const res = await fetch(url);
      if (!res.ok || !res.body) throw new Error(`part ${res.status}`);
      const reader = res.body.getReader();
      for (;;) { const { done, value } = await reader.read(); if (done) break; chunks.push(value); got += value.length; tick(value.length); }
      if (cache) { try { await cache.put(url, new Response(new Blob(chunks as BlobPart[]))); } catch { /* quota full: fine */ } }
      return chunks;
    } catch (e) { lastError = e; tick(-got); await new Promise((r) => setTimeout(r, 600 * (attempt + 1))); }
  }
  throw lastError instanceof Error ? lastError : new Error('Could not download a model part');
}

/** Downloads the parts (6 at a time) and joins them into one Blob. */
export async function fetchJoined(urls: string[], onProgress?: (loadedBytes: number) => void): Promise<Blob> {
  const results: Uint8Array[][] = new Array(urls.length);
  let loaded = 0, next = 0;
  const tick = (n: number) => { loaded += n; onProgress?.(Math.max(0, loaded)); };
  const worker = async () => { for (;;) { const i = next++; if (i >= urls.length) return; results[i] = await fetchPart(urls[i], tick); } };
  await Promise.all(Array.from({ length: Math.min(6, urls.length) }, worker));
  return new Blob(results.flat() as BlobPart[], { type: 'application/octet-stream' });
}

/** Joined parts kept in memory (a prefetch at page start fills this before the 3D code asks for it). */
export const joinedCache = new Map<string, Blob>();
const HINT = 'jiro-model-hint';
type Hint = { modelUrl: string; files: Record<string, string>; parts: Record<string, string[]> };
export function saveModelHint(h: Hint) {
  void pruneModelCache(Object.values(h.parts ?? {}).flat()); try { localStorage.setItem(HINT, JSON.stringify({ modelUrl: h.modelUrl, files: h.files, parts: h.parts })); } catch { /* private mode */ } }
/** Start downloading the last known model right away, in parallel with the settings request (returning visitors). */
export function prefetchModel() {
  let h: Hint | null = null;
  try { h = JSON.parse(localStorage.getItem(HINT) ?? 'null'); } catch { /* ignore */ }
  if (!h?.modelUrl || (navigator as any).connection?.saveData) return false;
  const parted = Object.values(h.parts ?? {}).filter((u) => Array.isArray(u) && u.length);
  for (const urls of parted) { const key = urls.join('|'); if (!joinedCache.has(key)) fetchJoined(urls).then((b) => joinedCache.set(key, b)).catch(() => {}); }
  const partedNames = new Set(Object.keys(h.parts ?? {}));
  const plain = [h.modelUrl, ...Object.values(h.files ?? {})].filter((u) => typeof u === 'string' && /^https?:/.test(u) && !partedNames.has(decodeURIComponent(u.split(/[?#]/)[0].split('/').pop() ?? '').toLowerCase()));
  for (const u of plain) fetch(u).then((r) => r.arrayBuffer()).catch(() => {});   // warms the browser cache
  return true;
}
