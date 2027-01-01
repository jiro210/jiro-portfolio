import { DRAFT_KEY } from './panel-story';
/**
 * Editor sidebar for the 3D Models tab, ordered from general to detailed:
 *  1. Library: every published character; add a model WITHOUT textures (.glb / .fbx, or a .zip of parts).
 *  2. The selected model: name, note, cover.
 *  3. Per material, Principled-BSDF style textures (or one packed ORM texture with channel routing).
 * The 3D view next to it (model-studio.ts) updates as soon as a picture is picked.
 * Saves straight to Supabase (not part of the layout "Save").
 */
import type { Ctx } from './ctx';
import { el } from './dom';
import { locale } from '../scripts/layout-apply';
import { dropZone, hint, section } from './fields';
import { rampField } from './color-ramp-field';
import type { Ramp } from '../scripts/color-ramp';
import { expandUpload, fetchModels, mapPictures, publishModel, renderCover, replaceModelFiles, MAX_BYTES, saveModels, type ModelEntry } from '../lib/models-store';
import { uploadMedia } from '../lib/media';
import { compressImage } from '../lib/compress-image';
import { deleteFiles, findUnused } from '../lib/storage-clean';
import type { ChannelTarget, MatMaps, Slot } from '../scripts/model-viewer';
import type { Studio } from './model-studio';

type Change = (maps: MatMaps) => MatMaps;
/** Texture đang tải lên: xem trước ngay bằng file trên máy, lưu xong thì bỏ khỏi danh sách. */
type Pending = { id: string; mat: string; change: Change };

// kept between re-renders of the side panel
let items: ModelEntry[] = [];
let selected = '';
let fetched = false;
const openMats = new Set<string>();
const rampStop = new Map<string, number>();
let dragging = false, redrawLater = false;
const pending: Pending[] = [];
let saving: Promise<void> = Promise.resolve();

export function modelsPanel(ctx: Ctx, studio: Studio): HTMLElement {
  const vi = locale() === 'vi';
  const t = (en: string, v: string) => (vi ? v : en);
  const root = el('div', { class: 'ed-panel ed-models' });
  const library = el('div', { class: 'ed-modellist' });
  const detail = el('div');

  const current = () => items.find((x) => x.id === selected) ?? null;
  /** Bản đã lưu cộng với những file còn đang tải lên. */
  const effective = (m: ModelEntry) => {
    const maps: Record<string, MatMaps> = { ...(m.maps ?? {}) };
    for (const p of pending) if (p.id === m.id) maps[p.mat] = p.change(maps[p.mat] ?? {});
    return maps;
  };
  const preview = () => { const m = current(); return studio.show(m, m ? effective(m) : {}); };

  /** Saves run one after another, each starting from the latest list, so quick uploads never overwrite each other. */
  const persist = (change: (list: ModelEntry[]) => ModelEntry[], ok = t('Saved ✓ — live for visitors', 'Đã lưu ✓ — khách thấy ngay')) =>
    (saving = saving.then(async () => {
      try {
        // start from what is stored now: the list kept here may be older than a change made in another window
        const next = change(await fetchModels(true));
        await saveModels(next); items = next; ctx.status(ok);
      }
      catch (e) { ctx.status(`${t('Could not save', 'Không lưu được')}: ${(e as Error).message}`, true); }
      draw();
    }));
  const patch = (id: string, fn: (e: ModelEntry) => ModelEntry, ok?: string) => persist((list) => list.map((x) => (x.id === id ? fn(x) : x)), ok);
  const move = (id: string, d: number) => void persist((list) => { const n = [...list], i = n.findIndex((x) => x.id === id); if (i >= 0 && n[i + d]) [n[i], n[i + d]] = [n[i + d], n[i]]; return n; });
  const setMaps = (id: string, mat: string, change: Change) =>
    patch(id, (e) => ({ ...e, maps: { ...(e.maps ?? {}), [mat]: change(e.maps?.[mat] ?? {}) } }), t('Texture saved ✓', 'Đã lưu texture ✓'));

  const SLOT_LABEL: Record<Slot, string> = { diffuse: 'Diffuse (Base Color)', diffuseAlpha: 'Diffuse + Alpha (cut-out)', specular: 'Specular', roughness: 'Roughness', metallic: 'Metallic', ao: 'AO', normal: 'Normal', clearcoat: 'Clearcoat', transmission: 'Transmission', emission: 'Emission', subsurface: 'Subsurface (SSS)' };
  const TARGETS: ChannelTarget[] = ['none', 'ao', 'roughness', 'metallic', 'specular', 'clearcoat', 'transmission', 'subsurface', 'emission', 'diffuse', 'normal'];

  /** One file slot: shows "✓ file" + replace/remove. A picked file appears in the 3D view at once, then uploads. */
  const slotRow = (m: ModelEntry, mat: string, label: string, url: string | undefined, key: string, put: (url: string | null) => Change) => {
    const input = el('input', { type: 'file', accept: 'image/*', hidden: true, 'data-slot': key });
    input.addEventListener('change', async () => {
      const f = input.files?.[0]; input.value = ''; if (!f) return;
      const local = URL.createObjectURL(f);
      const item: Pending = { id: m.id, mat, change: put(local) };
      pending.push(item);
      const shown = preview();
      try {
        ctx.status(`${t('Uploading', 'Đang tải')} ${label}…`);
        const file = await shrink(f, { quality: /normal|packed/i.test(key) ? 0.95 : 0.92 });
        const uploaded = await uploadMedia(file, 'models', (p) => ctx.status(`${t('Uploading', 'Đang tải')} ${label} · ${Math.round(p * 100)}%`));
        await shown;
        studio.alias(uploaded, local);
        pending.splice(pending.indexOf(item), 1);
        await setMaps(m.id, mat, put(uploaded));
      } catch (e) {
        if (pending.includes(item)) pending.splice(pending.indexOf(item), 1);
        ctx.status(`${t('Could not upload', 'Không tải được')}: ${(e as Error).message}`, true);
        void preview();
      } finally { void preview().finally(() => URL.revokeObjectURL(local)); }
    });
    return el('div', { class: 'ed-slot' },
      url ? el('img', { src: url, alt: '', width: 28, height: 28 }) : el('i', { class: 'ed-slot__empty' }),
      el('span', { class: 'ed-slot__name', text: label }),
      el('button', { type: 'button', class: 'ed-mini', text: url ? t('Replace', 'Đổi') : t('Upload', 'Tải lên'), onClick: () => input.click() }),
      url && el('button', { type: 'button', class: 'ed-mini', text: '✕', title: t('Remove', 'Gỡ'), onClick: () => void setMaps(m.id, mat, put(null)) }),
      input);
  };

  /* Color Ramp: kéo là khung 3D đổi theo, thả ra mới lưu. */
  const withRamp = (ramp: Ramp | undefined): Change => (now) => { const n = { ...now }; if (ramp) n.ramp = ramp; else delete n.ramp; return n; };
  let liveRamp: Pending | null = null;
  let previewTimer = 0;
  const rampBlock = (m: ModelEntry, mat: string, value: Ramp | undefined) => {
    const key = `${m.id}/${mat}`;
    const stage = (ramp: Ramp | undefined) => {
      const change = withRamp(ramp && (JSON.parse(JSON.stringify(ramp)) as Ramp));
      if (liveRamp && liveRamp.id === m.id && liveRamp.mat === mat && pending.includes(liveRamp)) liveRamp.change = change;
      else pending.push(liveRamp = { id: m.id, mat, change });
    };
    return rampField({
      t, value,
      selected: { get: () => rampStop.get(key) ?? 0, set: (i) => void rampStop.set(key, i) },
      preview: (ramp) => { stage(ramp); if (!previewTimer) previewTimer = window.setTimeout(() => { previewTimer = 0; void preview(); }, 120); },
      commit: (ramp) => {
        stage(ramp); const item = liveRamp!; liveRamp = null;
        void preview();
        void setMaps(m.id, mat, item.change).then(() => { pending.splice(pending.indexOf(item), 1); void preview(); });
      },
      dragging: (on) => { dragging = on; if (!on && redrawLater) { redrawLater = false; draw(); } },
    });
  };

  const materialBlock = (m: ModelEntry, mat: string) => {
    const maps: MatMaps = effective(m)[mat] ?? {};
    const slot = (s: Slot) => slotRow(m, mat, SLOT_LABEL[s], maps[s], s, (url) => (now) => { const n = { ...now }; if (url) n[s] = url; else delete n[s]; return n; });
    const packedOn = !!maps.packed;
    const toggle = el('input', { type: 'checkbox', checked: packedOn });
    toggle.addEventListener('change', () => void setMaps(m.id, mat, (now) => {
      const n = { ...now };
      if (toggle.checked) { n.packed = { url: '', r: 'ao', g: 'roughness', b: 'metallic' }; delete n.ao; delete n.roughness; delete n.metallic; } else delete n.packed;
      return n;
    }));
    const channelPick = (ch: 'r' | 'g' | 'b') => {
      const s = el('select', { class: 'ed-input ed-chan', 'aria-label': ch.toUpperCase() });
      for (const x of TARGETS) s.append(el('option', { value: x, text: x === 'none' ? t('— unused', '— bỏ trống') : SLOT_LABEL[x as Slot].replace(' (Base Color)', ''), selected: maps.packed?.[ch] === x }));
      s.addEventListener('change', () => void setMaps(m.id, mat, (now) => ({ ...now, packed: { ...now.packed!, [ch]: s.value as ChannelTarget } })));
      return el('label', { class: 'ed-chanrow' }, el('b', { class: `ed-chan__${ch}`, text: ch.toUpperCase() }), s);
    };
    const count = Object.entries(maps).filter(([k, v]) => k !== 'ramp' && (k === 'packed' ? !!(v as { url?: string }).url : !!v)).length;
    const sub = (title: string, ...kids: Node[]) => el('div', { class: 'ed-sub-block' }, el('h5', { class: 'ed-sub', text: title }), ...kids);
    const key = `${m.id}/${mat}`;
    const box = el('details', { class: 'ed-group ed-mat', 'data-mat': mat, open: openMats.has(key) },
      el('summary', { class: 'ed-group__head' }, el('span', { class: 'ed-mat__name', text: mat }), el('small', { text: count ? `${count} map` : t('no maps', 'chưa có map') })),
      el('div', { class: 'ed-group__body' },
        sub(t('Colour & detail', 'Màu và chi tiết'), slot('diffuse'), slot('diffuseAlpha'), ...(maps.diffuseAlpha ? [rampBlock(m, mat, maps.ramp)] : []), slot('normal')),
        sub(t('Surface', 'Bề mặt'),
          el('label', { class: 'ed-check' }, toggle, el('span', { text: t('Packed texture (ORM) – split into R/G/B', 'Texture gộp (ORM) – tách kênh R/G/B') })),
          packedOn
            ? el('div', { class: 'ed-packed' },
                slotRow(m, mat, 'ORM', maps.packed?.url || undefined, 'packed', (url) => (now) => ({ ...now, packed: { ...(now.packed ?? { r: 'ao', g: 'roughness', b: 'metallic' }), url: url ?? '' } })),
                channelPick('r'), channelPick('g'), channelPick('b'),
                hint(t('Blender default: R = Ambient Occlusion, G = Roughness, B = Metallic.', 'Mặc định Blender: R = Ambient Occlusion, G = Roughness, B = Metallic.')))
            : el('div', { class: 'ed-packed' }, slot('roughness'), slot('metallic'), slot('ao')),
          slot('specular')),
        sub(t('Advanced', 'Nâng cao'), slot('clearcoat'), slot('transmission'), slot('subsurface'), slot('emission'))));
    box.addEventListener('toggle', () => { if (box.open) { openMats.add(key); studio.focusMaterial(mat); } else openMats.delete(key); });
    return box;
  };

  /* ───── compress pictures uploaded before compression existed ───── */
  const mb = (n: number) => `${(n / 1048576).toFixed(1)} MB`;
  let compressing = false;
  async function compressOld() {
    if (compressing) return;
    compressing = true; draw();
    try {
      const list = await fetchModels(true);
      const todo = new Map<string, string>();
      for (const m of list) mapPictures(m, (url, key) => { if (!/\.webp(\?|$)/i.test(url) && /^https:/.test(url)) todo.set(url, key); return url; });
      const done = new Map<string, string>();
      let before = 0, after = 0, kept = 0, failed = 0, n = 0;
      for (const [url, key] of todo) {
        ctx.status(`${t('Compressing', 'Đang nén')} ${++n}/${todo.size}…`);
        try {
          const res = await fetch(url);
          if (!res.ok) throw new Error(String(res.status));
          const source = await res.blob();
          const small = await compressImage(source, { maxSize: key === 'thumb' ? 1024 : 2048, keepAlpha: key === 'thumb', quality: /normal|packed/i.test(key) ? 0.95 : 0.92 });
          if (!small) { kept++; continue; }
          const name = url.split('/').pop()!.replace(/^[a-z0-9]{8}-/, '').replace(/\.\w+(\?.*)?$/, '');
          done.set(url, await uploadMedia(new File([small], `${name}.webp`, { type: 'image/webp' }), 'models'));
          before += source.size; after += small.size;
        } catch { failed++; }
      }
      if (done.size) await persist((all) => all.map((x) => {
        const originals = { ...(x.originals ?? {}) };
        const next = mapPictures(x, (url) => { const to = done.get(url); if (to) originals[to] = url; return to ?? url; });
        return Object.keys(originals).length ? { ...next, originals } : next;
      }));
      ctx.status(`${t('Compressed', 'Đã nén')} ${done.size} ${t('pictures', 'ảnh')}${done.size ? `: ${mb(before)} → ${mb(after)}` : ''}`
        + (kept ? ` · ${t('kept as is', 'giữ nguyên')} ${kept}` : '') + (failed ? ` · ${t('failed', 'lỗi')} ${failed}` : ''), failed > 0);
    } catch (e) { ctx.status(`${t('Could not compress', 'Không nén được')}: ${(e as Error).message}`, true); }
    finally { compressing = false; draw(); }
  }
  const restoreOld = () => void persist((all) => all.map((x) => {
    if (!x.originals) return x;
    const { originals, ...rest } = x;
    return mapPictures(rest, (url) => originals[url] ?? url);
  }), t('Original pictures are back ✓', 'Đã dùng lại ảnh gốc ✓'));
  /* ───── delete stored files the site no longer shows ───── */
  let cleaning = false;
  async function cleanStorage() {
    if (cleaning || compressing) return;
    cleaning = true; draw();
    try {
      ctx.status(t('Looking for unused files…', 'Đang tìm file không dùng…'));
      let draft = ''; try { draft = localStorage.getItem(DRAFT_KEY) ?? ''; } catch { /* storage blocked */ }
      const unused = await findUnused(JSON.stringify(ctx.layout) + draft);
      if (!unused.length) { ctx.status(t('Nothing to delete ✓', 'Không có file thừa ✓')); return; }
      const size = mb(unused.reduce((a, f) => a + f.size, 0));
      if (!confirm(t(`Permanently delete ${unused.length} files (${size}) that the site does not show? This includes replaced files and the originals of compressed pictures. It cannot be undone.`,
        `Xoá vĩnh viễn ${unused.length} file (${size}) không hiện trên web? Gồm file đã bị thay thế và ảnh gốc của ảnh đã nén. Không khôi phục được.`))) { ctx.status(''); return; }
      ctx.status(t('Deleting…', 'Đang xoá…'));
      const gone = new Set(await deleteFiles(unused.map((f) => f.path)));
      const names = new Set([...gone].map((p) => p.split('/').pop()));
      if (items.some((m) => m.originals)) await persist((all) => all.map((x) => {
        if (!x.originals) return x;
        const left = Object.entries(x.originals).filter(([, old]) => !names.has(old.split('/').pop()));
        const { originals: _, ...others } = x;
        return left.length ? { ...others, originals: Object.fromEntries(left) } : others;
      }));
      const freed = mb(unused.filter((f) => gone.has(f.path)).reduce((a, f) => a + f.size, 0));
      ctx.status(`${t('Deleted', 'Đã xoá')} ${gone.size}/${unused.length} file · ${freed}`, gone.size < unused.length);
    } catch (e) { ctx.status(`${t('Could not delete', 'Không xoá được')}: ${(e as Error).message}`, true); }
    finally { cleaning = false; draw(); }
  }
  const compressRow = () => el('div', { class: 'ed-compress' },
    el('button', { type: 'button', class: 'ed-btn', 'data-compress': true, disabled: compressing || !items.length, text: t('Compress old textures', 'Nén texture cũ'), onClick: () => void compressOld() }),
    items.some((m) => m.originals) && el('button', { type: 'button', class: 'ed-btn', 'data-restore': true, disabled: compressing, text: t('Use the original pictures', 'Dùng lại ảnh gốc'), onClick: restoreOld }),
    el('button', { type: 'button', class: 'ed-btn', 'data-clean': true, disabled: cleaning || compressing || !fetched, text: t('Delete unused files (whole site)', 'Xoá file không dùng (toàn web)'), onClick: () => void cleanStorage() }),
    hint(t('New uploads are compressed automatically (WebP, up to 2048 px). Originals of old pictures stay in storage.', 'Ảnh tải lên mới được nén sẵn (WebP, tối đa 2048 px). Ảnh gốc của ảnh cũ vẫn nằm trong kho.')));
  const compressSlot = el('div', {});

  const shrink = async (f: File, opts: { maxSize?: number; quality?: number; keepAlpha?: boolean }) => {
    const small = await compressImage(f, opts);
    return small ? new File([small], f.name.replace(/\.\w+$/, '') + '.webp', { type: 'image/webp' }) : f;
  };

  const coverBlock = (m: ModelEntry) => {
    const input = el('input', { type: 'file', accept: 'image/*', hidden: true });
    input.addEventListener('change', async () => {
      const f = input.files?.[0]; input.value = ''; if (!f) return;
      try { ctx.status(t('Uploading cover…', 'Đang tải ảnh bìa…')); const url = await uploadMedia(await shrink(f, { maxSize: 1024, keepAlpha: true }), 'models', (p) => ctx.status(`${t('Uploading cover', 'Đang tải ảnh bìa')} · ${Math.round(p * 100)}%`)); await patch(m.id, (x) => ({ ...x, thumb: url }), t('Cover updated ✓', 'Đã đổi ảnh bìa ✓')); }
      catch (e) { ctx.status(`${t('Could not upload', 'Không tải được')}: ${(e as Error).message}`, true); }
    });
    return el('div', { class: 'ed-cover' },
      el('img', { src: m.thumb, alt: '', class: 'ed-cover__img' }),
      el('div', { class: 'ed-cover__btns' },
        el('b', { text: t('Cover image', 'Ảnh bìa') }),
        el('button', { type: 'button', class: 'ed-btn', text: t('Upload my own cover', 'Tải ảnh bìa của bạn'), onClick: () => input.click() }),
        el('button', { type: 'button', class: 'ed-btn', text: t('Render from model (with textures)', 'Chụp từ model (có texture)'), onClick: async () => {
          try { ctx.status(t('Rendering cover…', 'Đang chụp ảnh bìa…')); const next = await renderCover(current() ?? m); await patch(m.id, (x) => ({ ...x, thumb: next.thumb, textures: next.textures }), t('Cover updated ✓', 'Đã cập nhật ảnh bìa ✓')); }
          catch (e) { ctx.status(`${t('Could not render', 'Không chụp được')}: ${(e as Error).message}`, true); }
        } }),
        input));
  };

  /** Tải file mới cho model đang chọn: giữ tên, ảnh bìa, texture theo material và animation. */
  const reupload = (m: ModelEntry) => dropZone({
    accept: '.glb,.fbx,.zip', multiple: true, title: t('Re-upload this model', 'Tải lại model này'),
    sub: t('Keeps name, cover, animations and textures (matched by material name).', 'Giữ tên, ảnh bìa, animation và texture (khớp theo tên material).'),
    onFiles: async (picked) => {
      try {
        ctx.status(t('Reading the model…', 'Đang đọc model…'));
        const latest = (await fetchModels(true)).find((x) => x.id === m.id) ?? m;
        const { patch: apply, lost } = await replaceModelFiles(latest, await expandUpload(picked), { onProgress: (w, f) => ctx.status(`${t('Uploading', 'Đang tải')} ${w} · ${Math.round(f * 100)}%`) });
        await patch(m.id, apply, lost.length
          ? `${t('Model replaced. No material with this name any more', 'Đã thay model. Không còn material tên')}: ${lost.join(', ')}`
          : t('Model replaced ✓', 'Đã thay model ✓'));
      } catch (e) { ctx.status(`${t('Could not replace', 'Không thay được')}: ${(e as Error).message}`, true); }
    },
  });

  /** Animation rời: mỗi clip trong file thành một dòng; xương phải trùng tên với model. */
  const animSection = (m: ModelEntry) => {
    const add = dropZone({
      accept: '.glb,.fbx', multiple: true, title: t('Add animation', 'Thêm animation'),
      sub: t('.glb / .fbx exported from the same rig (same bone names).', '.glb / .fbx xuất từ cùng bộ rig (trùng tên xương).'),
      onFiles: async (picked) => {
        try {
          const added: NonNullable<ModelEntry['anims']> = [];
          const partial: string[] = [];
          for (const file of picked) {
            if (!/\.(glb|fbx)$/i.test(file.name)) throw new Error(`"${file.name}": .glb / .fbx`);
            if (file.size > MAX_BYTES) throw new Error(`"${file.name}" > 50 MB`);
            ctx.status(`${t('Checking', 'Đang kiểm tra')} ${file.name}…`);
            const clips = await studio.readAnimations(file);
            if (!clips.length) throw new Error(t(`"${file.name}" has no animation.`, `"${file.name}" không có animation.`));
            if (!clips.some((c) => c.matched)) throw new Error(t(`"${file.name}": no bone name matches this model.`, `"${file.name}": không xương nào trùng tên với model này.`));
            const url = await uploadMedia(file, 'models', (p) => ctx.status(`${t('Uploading', 'Đang tải')} ${file.name} · ${Math.round(p * 100)}%`));
            const base = file.name.replace(/\.(glb|fbx)$/i, '');
            clips.forEach((c, index) => {
              if (!c.matched) return;
              const name = clips.length > 1 ? `${base} · ${c.clip.name || index + 1}` : base;
              if (c.matched < c.total) partial.push(`${name} (${c.matched}/${c.total})`);
              added.push({ id: `${Date.now().toString(36)}-${added.length}`, name, url, index });
            });
          }
          await patch(m.id, (x) => ({ ...x, anims: [...(x.anims ?? []), ...added] }), partial.length
            ? `${t('Added, but some bones are missing', 'Đã thêm, nhưng thiếu một số xương')}: ${partial.join(', ')}`
            : t('Animation added ✓', 'Đã thêm animation ✓'));
        } catch (e) { ctx.status(`${t('Could not add', 'Không thêm được')}: ${(e as Error).message}`, true); }
      },
    });
    const rows = (m.anims ?? []).map((a) => {
      const name = el('input', { type: 'text', class: 'ed-input', value: a.name, maxlength: 60, 'aria-label': t('Animation name', 'Tên animation') });
      name.addEventListener('change', () => { const next = name.value.trim(); if (next) void patch(m.id, (x) => ({ ...x, anims: (x.anims ?? []).map((y) => (y.id === a.id ? { ...y, name: next } : y)) })); });
      return el('div', { class: 'ed-animrow', 'data-anim': a.id }, name,
        el('button', { type: 'button', class: 'ed-mini', text: '✕', title: t('Delete', 'Xoá'), onClick: () => { if (confirm(t(`Delete "${a.name}"?`, `Xoá "${a.name}"?`))) void patch(m.id, (x) => ({ ...x, anims: (x.anims ?? []).filter((y) => y.id !== a.id) }), t('Deleted ✓', 'Đã xoá ✓')); } }));
    });
    return section(t('Animations', 'Animation'), hint(t('Play them with the list at the bottom right of the 3D view. Visitors get the same list.', 'Chạy bằng danh sách ở góc dưới phải khung 3D. Khách cũng thấy danh sách này.')), ...rows, add);
  };

  function draw() {
    if (dragging) { redrawLater = true; return; }   // never pull a stop out from under the pointer
    if (!current()) selected = items[0]?.id ?? '';
    library.replaceChildren(...(items.length ? items.map((m, i) => {
      const on = m.id === selected;
      const partsInfo = (m.parts?.length ?? 1) > 1 ? ` · ${m.parts!.length} ${t('files', 'file')}` : '';
      return el('div', { class: `ed-modelcard${on ? ' is-open' : ''}`, 'data-model': m.id }, el('div', { class: 'ed-modelrow' },
        el('button', { type: 'button', class: 'ed-modelrow__main', 'aria-pressed': String(on), title: t('Show this model', 'Xem model này'), onClick: () => { selected = m.id; draw(); } },
          el('img', { src: m.thumb, alt: '', width: 48, height: 60 }),
          el('span', { class: 'ed-modelrow__fields' }, el('b', { text: m.title }), el('small', { text: `${m.tris.toLocaleString('en-US')} tris · ${m.textures} ${t('textures', 'texture')}${m.bones ? ` · ${m.bones} bones` : ''}${partsInfo}` }))),
        el('div', { class: 'ed-modelrow__btns' },
          el('button', { type: 'button', class: 'ed-mini', text: '↑', disabled: i === 0, title: t('Move up', 'Lên'), onClick: () => move(m.id, -1) }),
          el('button', { type: 'button', class: 'ed-mini', text: '↓', disabled: i === items.length - 1, title: t('Move down', 'Xuống'), onClick: () => move(m.id, 1) }),
          el('a', { class: 'ed-mini', href: `${vi ? '/vi' : ''}/models/?m=${encodeURIComponent(m.id)}`, target: '_blank', rel: 'noopener', text: '↗', title: t('Open', 'Mở') }),
          el('button', { type: 'button', class: 'ed-mini', text: '✕', title: t('Remove from gallery (file stays in storage)', 'Gỡ khỏi gallery (file vẫn còn trong kho)'), onClick: () => { if (confirm(t(`Remove "${m.title}"?`, `Gỡ "${m.title}"?`))) void persist((list) => list.filter((x) => x.id !== m.id), t('Removed ✓', 'Đã gỡ ✓')); } }))));
    }) : [hint(fetched ? t('No characters yet. Add a model below.', 'Chưa có nhân vật nào. Thêm model ở dưới.') : t('Loading…', 'Đang tải…'))]));

    compressSlot.replaceChildren(compressRow());
    const m = current();
    detail.replaceChildren();
    if (m) {
      const name = el('input', { type: 'text', class: 'ed-input', value: m.title, maxlength: 80, 'aria-label': t('Name', 'Tên') });
      const note = el('input', { type: 'text', class: 'ed-input', value: m.note, maxlength: 300, placeholder: t('Short note…', 'Ghi chú ngắn…'), 'aria-label': t('Note', 'Ghi chú') });
      const commit = () => void patch(m.id, (x) => ({ ...x, title: name.value.trim() || x.title, note: note.value.trim() }));
      name.addEventListener('change', commit); note.addEventListener('change', commit);
      const mats = m.materials ?? [];
      detail.append(
        section(t('Selected model', 'Model đang chọn'), el('label', { class: 'ed-field' }, el('span', { text: t('Name', 'Tên') }), name), el('label', { class: 'ed-field' }, el('span', { text: t('Note', 'Ghi chú') }), note), coverBlock(m), reupload(m)),
        animSection(m),
        section(t('Textures by material', 'Texture theo material'),
          mats.length ? hint(t('Pick a picture and the 3D view changes at once. It is saved and live for visitors.', 'Chọn ảnh là khung 3D đổi ngay. Ảnh được lưu và khách thấy luôn.')) : hint(t('Material list unknown (older upload). Re-upload this model to attach textures.', 'Chưa có danh sách material (bản tải cũ). Hãy tải lại model để gắn texture.')),
          ...mats.map((mat) => materialBlock(m, mat))));
    }
    if (fetched) void preview();
  }

  const drop = dropZone({
    accept: '.glb,.fbx,.zip', multiple: true, title: t('Add a model (no textures)', 'Thêm model (không texture)'),
    sub: t('.glb / .fbx, or a .zip of parts (each part ≤ 50 MB). Add textures afterwards.', '.glb / .fbx, hoặc .zip chia phần (mỗi phần ≤ 50 MB). Thêm texture sau.'),
    onFiles: async (picked) => {
      try {
        ctx.status(t('Reading the model…', 'Đang đọc model…'));
        const files = await expandUpload(picked);
        items = await publishModel(files, { title: files[0].name.replace(/\.(glb|fbx)$/i, ''), note: '' }, { onProgress: (w, f) => ctx.status(`${t('Uploading', 'Đang tải')} ${w} · ${Math.round(f * 100)}%`) });
        selected = items[0].id;
        ctx.status(t('Published ✓ — now add textures below', 'Đã đăng ✓ — giờ thêm texture ở bên dưới')); draw();
      } catch (e) { ctx.status(`${t('Could not publish', 'Không đăng được')}: ${(e as Error).message}`, true); }
    },
  });
  root.append(
    section(t('Library', 'Thư viện model'), hint(t('Characters shown on the 3D Models page. Changes here save immediately.', 'Các nhân vật hiện ở trang Mô hình 3D. Thay đổi ở đây được lưu ngay.')), library, drop, compressSlot),
    detail,
  );
  draw();
  // the sidebar is rebuilt often: ask the server only once per editor session
  if (!fetched) void fetchModels(true).then((x) => { items = x; fetched = true; draw(); }).catch((e) => ctx.status(`${t('Could not load', 'Không tải được')}: ${(e as Error).message}`, true));
  return root;
}
