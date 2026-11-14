/** Big files are stored as several ≤ 40 MB parts (Supabase Free allows 50 MB per file) and joined again in the visitor's browser. */
export const PART_SIZE = 40 * 1024 * 1024;

async function fetchPart(url: string, tick: (bytes: number) => void): Promise<Uint8Array[]> {
  let lastError: unknown;
  for (let attempt = 0; attempt < 3; attempt++) {
    const chunks: Uint8Array[] = [];
    let got = 0;
    try {
      const res = await fetch(url);
      if (!res.ok || !res.body) throw new Error(`part ${res.status}`);
      const reader = res.body.getReader();
      for (;;) { const { done, value } = await reader.read(); if (done) break; chunks.push(value); got += value.length; tick(value.length); }
      return chunks;
    } catch (e) { lastError = e; tick(-got); await new Promise((r) => setTimeout(r, 600 * (attempt + 1))); }
  }
  throw lastError instanceof Error ? lastError : new Error('Could not download a model part');
}

/** Downloads the parts (3 at a time) and joins them into one Blob. */
export async function fetchJoined(urls: string[], onProgress?: (loadedBytes: number) => void): Promise<Blob> {
  const results: Uint8Array[][] = new Array(urls.length);
  let loaded = 0, next = 0;
  const tick = (n: number) => { loaded += n; onProgress?.(Math.max(0, loaded)); };
  const worker = async () => { for (;;) { const i = next++; if (i >= urls.length) return; results[i] = await fetchPart(urls[i], tick); } };
  await Promise.all(Array.from({ length: Math.min(3, urls.length) }, worker));
  return new Blob(results.flat() as BlobPart[], { type: 'application/octet-stream' });
}
