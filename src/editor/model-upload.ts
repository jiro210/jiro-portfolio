/** Import a 3D model made of one or many files: .glb, .gltf (+ .bin + textures), .fbx (+ textures), a folder, or a .zip of those. */
// @ts-ignore — three ships this module without types
import { unzip } from 'three/examples/jsm/libs/fflate.module.js';

import { PART_SIZE } from '../lib/parts';

export type ModelSet = { modelUrl: string; files: Record<string, string>; parts: Record<string, string[]> };
type Entry = { name: string; file: File };

const base = (p: string) => p.split(/[\\/]/).pop() ?? p;

/** Files and folders dropped on a zone (folders are walked recursively). */
export async function collectDropped(dt: DataTransfer): Promise<File[]> {
  const entries = [...dt.items].map((i) => (i.kind === 'file' ? i.webkitGetAsEntry?.() : null)).filter(Boolean) as FileSystemEntry[];
  if (!entries.length) return [...dt.files];
  const out: File[] = [];
  const walk = async (e: FileSystemEntry): Promise<void> => {
    if (e.isFile) { out.push(await new Promise<File>((res, rej) => (e as FileSystemFileEntry).file(res, rej))); return; }
    const reader = (e as FileSystemDirectoryEntry).createReader();
    for (;;) {
      const batch = await new Promise<FileSystemEntry[]>((res, rej) => reader.readEntries(res, rej));
      if (!batch.length) break;
      for (const child of batch) await walk(child);
    }
  };
  for (const e of entries) await walk(e);
  return out;
}

const unzipFile = (f: File) => new Promise<Entry[]>((resolve, reject) => {
  void f.arrayBuffer().then((buf) => unzip(new Uint8Array(buf), (err: Error | null, data: Record<string, Uint8Array>) => {
    if (err) return reject(new Error(`Could not open ${f.name}: ${err.message}`));
    resolve(Object.entries(data).filter(([p]) => !p.endsWith('/') && !/(^|\/)(__MACOSX|\.DS_Store)/.test(p)).map(([p, bytes]) => ({ name: base(p), file: new File([bytes as BlobPart], base(p)) })));
  }));
});

export async function importModelSet(
  inputs: File[],
  upload: (f: File, folder: string, onProgress?: (fraction: number) => void) => Promise<string>,
  status: (msg: string, error?: boolean) => void,
): Promise<ModelSet> {
  // 1) flatten zips; later files with the same name replace earlier ones
  const byName = new Map<string, Entry>();
  for (const f of inputs) {
    const list = /\.zip$/i.test(f.name) ? await unzipFile(f) : [{ name: base(f.name), file: f }];
    for (const e of list) byName.set(e.name.toLowerCase(), e);
  }
  const all = [...byName.values()];
  const main = all.find((e) => /\.glb$/i.test(e.name)) ?? all.find((e) => /\.gltf$/i.test(e.name)) ?? all.find((e) => /\.fbx$/i.test(e.name));
  if (!main) throw new Error('No model found. Include a .glb, .gltf or .fbx file (with its textures), or a .zip containing them.');

  // 2) a .gltf must come with every external file it points to
  if (/\.gltf$/i.test(main.name)) {
    let json: { buffers?: { uri?: string }[]; images?: { uri?: string }[] };
    try { json = JSON.parse(await main.file.text()); } catch { throw new Error(`${main.name} is not valid glTF JSON.`); }
    const refs = [...(json.buffers ?? []), ...(json.images ?? [])].map((x) => x.uri).filter((u): u is string => !!u && !/^data:/i.test(u));
    const missing = [...new Set(refs.map((u) => { try { return base(decodeURIComponent(u)); } catch { return base(u); } }))].filter((n) => !byName.has(n.toLowerCase()));
    if (missing.length) throw new Error(`${main.name} needs these files too: ${missing.slice(0, 6).join(', ')}${missing.length > 6 ? '…' : ''}. Select them together with the .gltf, drop the whole folder, or use a .zip.`);
  }

  // 3) upload everything; the model file last so a half-finished import never goes live
  const id = Date.now().toString(36);
  const others = all.filter((e) => e !== main);
  const queue = [...others, main];
  const total = queue.reduce((s, e) => s + e.file.size, 0);
  let done = 0;
  const files: Record<string, string> = {};
  const parts: Record<string, string[]> = {};
  let modelUrl = '';
  const mb = (n: number) => `${(n / 1048576).toFixed(n > 1e7 ? 0 : 1)} MB`;
  const baseOf = (u: string) => decodeURIComponent(u.split(/[?#]/)[0].split('/').pop() ?? '').toLowerCase();
  for (const [i, e] of queue.entries()) {
    const label = (frac: number, extra = '') => status(`Uploading ${i + 1}/${queue.length} · ${e.name}${extra} · ${Math.round(frac * 100)}% (${mb(done + e.file.size * frac)} of ${mb(total)})`);
    let url: string;
    if (e.file.size > PART_SIZE) {
      // too big for one storage object on the free plan: store as parts, joined again when the page loads the model
      const n = Math.ceil(e.file.size / PART_SIZE);
      const urls: string[] = [];
      for (let p = 0; p < n; p++) {
        const slice = new File([e.file.slice(p * PART_SIZE, (p + 1) * PART_SIZE)], `${e.name}.part${String(p).padStart(3, '0')}`);
        urls.push(await upload(slice, `models/${id}`, (f) => label((p * PART_SIZE + slice.size * f) / e.file.size, ` (part ${p + 1}/${n})`)));
      }
      url = urls[0].replace(/\.part000$/, '');
      parts[e === main ? baseOf(url) : e.name.toLowerCase()] = urls;
    } else {
      url = await upload(e.file, `models/${id}`, (frac) => label(frac));
    }
    done += e.file.size;
    if (e === main) modelUrl = url; else if (!parts[e.name.toLowerCase()]) files[e.name.toLowerCase()] = url;
  }
  return { modelUrl, files, parts };
}
