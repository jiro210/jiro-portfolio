/**
 * Editor sidebar for the 3D Models tab.
 *  1. Add a model WITHOUT textures (.glb / .fbx, or a .zip of parts when it is too big for one file).
 *  2. Later, per material, upload Principled-BSDF style textures: Diffuse, Roughness, Metallic, AO, Normal, Clearcoat, Transmission,
 *     or tick "packed" (ORM) and route its R/G/B channels to AO / Roughness / Metallic.
 * Saves straight to Supabase (not part of the layout "Save").
 */
import type { Ctx } from './ctx';
import { el } from './dom';
import { locale } from '../scripts/layout-apply';
import { dropZone, hint, section } from './fields';
import { expandUpload, fetchModels, publishModel, renderCover, saveModels, type ModelEntry } from '../lib/models-store';
import { uploadMedia } from '../lib/media';
import type { ChannelTarget, MatMaps, Slot } from '../scripts/model-viewer';

export function modelsPanel(ctx: Ctx): HTMLElement {
  const vi = locale() === 'vi';
  const t = (en: string, v: string) => (vi ? v : en);
  const root = el('div', { class: 'ed-panel ed-models' });
  const list = el('div', { class: 'ed-modellist' });
  let items: ModelEntry[] = [];
  const open = new Set<string>();

  const persist = async (next: ModelEntry[], ok = t('Saved ✓ — live for visitors', 'Đã lưu ✓ — khách thấy ngay')) => {
    try { await saveModels(next); items = next; ctx.status(ok); } catch (e) { ctx.status(`${t('Could not save', 'Không lưu được')}: ${(e as Error).message}`, true); }
    draw();
  };
  const patch = (id: string, fn: (e: ModelEntry) => ModelEntry, ok?: string) => persist(items.map((x) => (x.id === id ? fn(x) : x)), ok);
  const move = (i: number, d: number) => { const n = [...items]; [n[i], n[i + d]] = [n[i + d], n[i]]; void persist(n); };

  const SLOT_LABEL: Record<Slot, string> = { diffuse: 'Diffuse (Base Color)', diffuseAlpha: 'Diffuse + Alpha (cut-out)', specular: 'Specular', roughness: 'Roughness', metallic: 'Metallic', ao: 'AO', normal: 'Normal', clearcoat: 'Clearcoat', transmission: 'Transmission', emission: 'Emission', subsurface: 'Subsurface (SSS)' };
  const TARGETS: ChannelTarget[] = ['none', 'ao', 'roughness', 'metallic', 'specular', 'clearcoat', 'transmission', 'subsurface', 'emission', 'diffuse', 'normal'];

  /** One file slot: shows "✓ file" + replace/remove, uploads on pick. */
  const slotRow = (m: ModelEntry, mat: string, label: string, url: string | undefined, onSet: (url: string | null) => void) => {
    const input = el('input', { type: 'file', accept: 'image/*', hidden: true });
    input.addEventListener('change', async () => {
      const f = input.files?.[0]; input.value = ''; if (!f) return;
      try { ctx.status(`${t('Uploading', 'Đang tải')} ${label}…`); onSet(await uploadMedia(f, 'models', (p) => ctx.status(`${t('Uploading', 'Đang tải')} ${label} · ${Math.round(p * 100)}%`))); }
      catch (e) { ctx.status(`${t('Could not upload', 'Không tải được')}: ${(e as Error).message}`, true); }
    });
    return el('div', { class: 'ed-slot' },
      url ? el('img', { src: url, alt: '', width: 28, height: 28 }) : el('i', { class: 'ed-slot__empty' }),
      el('span', { class: 'ed-slot__name', text: label }),
      el('button', { type: 'button', class: 'ed-mini', text: url ? t('Replace', 'Đổi') : t('Upload', 'Tải lên'), onClick: () => input.click() }),
      url && el('button', { type: 'button', class: 'ed-mini', text: '✕', title: t('Remove', 'Gỡ'), onClick: () => onSet(null) }),
      input);
  };

  const materialBlock = (m: ModelEntry, mat: string) => {
    const maps: MatMaps = m.maps?.[mat] ?? {};
    const setMaps = (next: MatMaps) => patch(m.id, (e) => ({ ...e, maps: { ...(e.maps ?? {}), [mat]: next } }), t('Texture saved ✓', 'Đã lưu texture ✓'));
    const slot = (s: Slot) => slotRow(m, mat, SLOT_LABEL[s], maps[s], (url) => { const n = { ...maps }; if (url) n[s] = url; else delete n[s]; void setMaps(n); });
    const packedOn = !!maps.packed;
    const toggle = el('input', { type: 'checkbox', checked: packedOn });
    toggle.addEventListener('change', () => { const n = { ...maps }; if (toggle.checked) { n.packed = { url: '', r: 'ao', g: 'roughness', b: 'metallic' }; delete n.ao; delete n.roughness; delete n.metallic; } else delete n.packed; void setMaps(n); });
    const sel = (ch: 'r' | 'g' | 'b') => {
      const s = el('select', { class: 'ed-input ed-chan', 'aria-label': ch.toUpperCase() });
      for (const x of TARGETS) s.append(el('option', { value: x, text: x === 'none' ? t('— unused', '— bỏ trống') : SLOT_LABEL[x as Slot].replace(' (Base Color)', ''), selected: maps.packed?.[ch] === x }));
      s.addEventListener('change', () => void setMaps({ ...maps, packed: { ...maps.packed!, [ch]: s.value as ChannelTarget } }));
      return el('label', { class: 'ed-chanrow' }, el('b', { class: `ed-chan__${ch}`, text: ch.toUpperCase() }), s);
    };
    return el('div', { class: 'ed-mat' },
      el('b', { class: 'ed-mat__name', text: mat }),
      slot('diffuse'), slot('diffuseAlpha'), slot('normal'), slot('specular'),
      el('label', { class: 'ed-check' }, toggle, el('span', { text: t('Packed texture (ORM) – split into R/G/B', 'Texture gộp (ORM) – tách kênh R/G/B') })),
      packedOn
        ? el('div', { class: 'ed-packed' },
            slotRow(m, mat, 'ORM', maps.packed?.url || undefined, (url) => void setMaps({ ...maps, packed: { ...maps.packed!, url: url ?? '' } })),
            sel('r'), sel('g'), sel('b'),
            hint(t('Blender default: R = Ambient Occlusion, G = Roughness, B = Metallic.', 'Mặc định Blender: R = Ambient Occlusion, G = Roughness, B = Metallic.')))
        : el('div', { class: 'ed-packed' }, slot('roughness'), slot('metallic'), slot('ao')),
      slot('clearcoat'), slot('transmission'), slot('subsurface'), slot('emission'));
  };

  const coverBlock = (m: ModelEntry) => {
    const input = el('input', { type: 'file', accept: 'image/*', hidden: true });
    input.addEventListener('change', async () => {
      const f = input.files?.[0]; input.value = ''; if (!f) return;
      try { ctx.status(t('Uploading cover…', 'Đang tải ảnh bìa…')); const url = await uploadMedia(f, 'models', (p) => ctx.status(`${t('Uploading cover', 'Đang tải ảnh bìa')} · ${Math.round(p * 100)}%`)); await patch(m.id, (x) => ({ ...x, thumb: url }), t('Cover updated ✓', 'Đã đổi ảnh bìa ✓')); }
      catch (e) { ctx.status(`${t('Could not upload', 'Không tải được')}: ${(e as Error).message}`, true); }
    });
    return el('div', { class: 'ed-cover' },
      el('img', { src: m.thumb, alt: '', class: 'ed-cover__img' }),
      el('div', { class: 'ed-cover__btns' },
        el('b', { text: t('Cover image', 'Ảnh bìa') }),
        el('button', { type: 'button', class: 'ed-btn', text: t('Upload my own cover', 'Tải ảnh bìa của bạn'), onClick: () => input.click() }),
        el('button', { type: 'button', class: 'ed-btn', text: t('Render from model (with textures)', 'Chụp từ model (có texture)'), onClick: async () => {
          try { ctx.status(t('Rendering cover…', 'Đang chụp ảnh bìa…')); const next = await renderCover(m); await patch(m.id, () => next, t('Cover updated ✓', 'Đã cập nhật ảnh bìa ✓')); }
          catch (e) { ctx.status(`${t('Could not render', 'Không chụp được')}: ${(e as Error).message}`, true); }
        } }),
        input));
  };

  const texturesBlock = (m: ModelEntry) => {
    const box = el('div', { class: 'ed-tex' }, el('b', { class: 'ed-tex__title', text: t('Textures & shader', 'Texture & shader') }));
    const mats = m.materials ?? [];
    if (!mats.length) { box.append(hint(t('Material list unknown (older upload). Re-upload this model to attach textures.', 'Chưa có danh sách material (bản tải cũ). Hãy tải lại model để gắn texture.'))); return box; }
    box.append(...mats.map((mat) => materialBlock(m, mat)));
    return box;
  };

  function draw() {
    list.replaceChildren(...(items.length ? items.map((m, i) => {
      const name = el('input', { type: 'text', class: 'ed-input', value: m.title, maxlength: 80, 'aria-label': t('Name', 'Tên') });
      const note = el('input', { type: 'text', class: 'ed-input', value: m.note, maxlength: 300, placeholder: t('Short note…', 'Ghi chú ngắn…'), 'aria-label': t('Note', 'Ghi chú') });
      const commit = () => void patch(m.id, (x) => ({ ...x, title: name.value.trim() || x.title, note: note.value.trim() }));
      name.addEventListener('change', commit); note.addEventListener('change', commit);
      const partsInfo = (m.parts?.length ?? 1) > 1 ? ` · ${m.parts!.length} ${t('parts', 'phần')}` : '';
      const isOpen = open.has(m.id);
      const toggle = () => { if (open.has(m.id)) open.delete(m.id); else open.add(m.id); draw(); };
      const head = el('div', { class: 'ed-modelrow' },
        el('button', { type: 'button', class: 'ed-modelrow__main', 'aria-expanded': String(isOpen), title: t('Click to edit this model', 'Bấm để chỉnh model này'), onClick: toggle },
          el('img', { src: m.thumb, alt: '', width: 56, height: 70 }),
          el('span', { class: 'ed-modelrow__fields' }, el('b', { text: m.title }), el('small', { text: `${m.tris.toLocaleString('en-US')} tris · ${m.textures} ${t('textures', 'texture')}${m.bones ? ` · ${m.bones} bones` : ''}${partsInfo}` })),
          el('span', { class: 'ed-modelrow__chev', 'aria-hidden': 'true', text: isOpen ? '▾' : '▸' })),
        el('div', { class: 'ed-modelrow__btns' },
          el('button', { type: 'button', class: 'ed-mini', text: '↑', disabled: i === 0, title: t('Move up', 'Lên'), onClick: () => move(i, -1) }),
          el('button', { type: 'button', class: 'ed-mini', text: '↓', disabled: i === items.length - 1, title: t('Move down', 'Xuống'), onClick: () => move(i, 1) }),
          el('a', { class: 'ed-mini', href: `${vi ? '/vi' : ''}/models/?m=${encodeURIComponent(m.id)}`, target: '_blank', rel: 'noopener', text: '↗', title: t('Open', 'Mở') }),
          el('button', { type: 'button', class: 'ed-mini', text: '✕', title: t('Remove from gallery (file stays in storage)', 'Gỡ khỏi gallery (file vẫn còn trong kho)'), onClick: () => { if (confirm(t(`Remove "${m.title}"?`, `Gỡ "${m.title}"?`))) void persist(items.filter((_, j) => j !== i), t('Removed ✓', 'Đã gỡ ✓')); } })));
      return el('div', { class: `ed-modelcard${isOpen ? ' is-open' : ''}` }, head,
        isOpen && el('div', { class: 'ed-modelbody' }, el('label', { class: 'ed-field' }, el('span', { text: t('Name', 'Tên') }), name), el('label', { class: 'ed-field' }, el('span', { text: t('Note', 'Ghi chú') }), note), coverBlock(m), texturesBlock(m)));
    }) : [hint(t('No characters yet. Add a model below.', 'Chưa có nhân vật nào. Thêm model ở dưới.'))]));
  }

  const drop = dropZone({
    accept: '.glb,.fbx,.zip', multiple: true, title: t('Add a model (no textures)', 'Thêm model (không texture)'),
    sub: t('.glb / .fbx, or a .zip of parts (each part ≤ 50 MB). Add textures afterwards.', '.glb / .fbx, hoặc .zip chia phần (mỗi phần ≤ 50 MB). Thêm texture sau.'),
    onFiles: async (picked) => {
      try {
        ctx.status(t('Reading the model…', 'Đang đọc model…'));
        const files = await expandUpload(picked);
        items = await publishModel(files, { title: files[0].name.replace(/\.(glb|fbx)$/i, ''), note: '' }, { onProgress: (w, f) => ctx.status(`${t('Uploading', 'Đang tải')} ${w} · ${Math.round(f * 100)}%`) });
        open.add(items[0].id);
        ctx.status(t('Published ✓ — now add textures below', 'Đã đăng ✓ — giờ thêm texture ở bên dưới')); draw();
      } catch (e) { ctx.status(`${t('Could not publish', 'Không đăng được')}: ${(e as Error).message}`, true); }
    },
  });
  root.append(
    section(t('3D Models gallery', 'Gallery mô hình 3D'), hint(t('Characters shown on the 3D Models tab. Changes here save immediately.', 'Các nhân vật hiện ở tab Mô hình 3D. Thay đổi ở đây được lưu ngay.')), list),
    section(t('Upload', 'Tải lên'), drop),
  );
  void fetchModels(true).then((x) => { items = x; draw(); }).catch((e) => ctx.status(`${t('Could not load', 'Không tải được')}: ${(e as Error).message}`, true));
  return root;
}
