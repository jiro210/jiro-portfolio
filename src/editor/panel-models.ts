/** Editor sidebar for the 3D Models tab: upload a .glb, rename, add a note, reorder, remove. Saves straight to Supabase (not part of the layout "Save"). */
import type { Ctx } from './ctx';
import { el } from './dom';
import { locale } from '../scripts/layout-apply';
import { button, dropZone, hint, section } from './fields';
import { fetchModels, publishModel, saveModels, type ModelEntry } from '../lib/models-store';

export function modelsPanel(ctx: Ctx): HTMLElement {
  const t = (en: string, vi: string) => (locale() === 'vi' ? vi : en);
  const root = el('div', { class: 'ed-panel ed-models' });
  const list = el('div', { class: 'ed-modellist' });
  let items: ModelEntry[] = [];
  const persist = async (next: ModelEntry[], ok = t('Saved ✓ — live for visitors', 'Đã lưu ✓ — khách thấy ngay')) => {
    try { await saveModels(next); items = next; ctx.status(ok); } catch (e) { ctx.status(`${t('Could not save', 'Không lưu được')}: ${(e as Error).message}`, true); }
    draw();
  };
  const move = (i: number, d: number) => { const n = [...items]; [n[i], n[i + d]] = [n[i + d], n[i]]; void persist(n); };
  function draw() {
    list.replaceChildren(...(items.length ? items.map((m, i) => {
      const name = el('input', { type: 'text', class: 'ed-input', value: m.title, maxlength: 80, 'aria-label': t('Name', 'Tên') });
      const note = el('input', { type: 'text', class: 'ed-input', value: m.note, maxlength: 300, placeholder: t('Short note…', 'Ghi chú ngắn…'), 'aria-label': t('Note', 'Ghi chú') });
      const commit = () => { const n = items.map((x, j) => (j === i ? { ...x, title: name.value.trim() || x.title, note: note.value.trim() } : x)); void persist(n); };
      name.addEventListener('change', commit); note.addEventListener('change', commit);
      return el('div', { class: 'ed-modelrow' },
        el('img', { src: m.thumb, alt: '', width: 56, height: 70 }),
        el('div', { class: 'ed-modelrow__fields' }, name, note, el('small', { text: `${m.tris.toLocaleString('en-US')} tris · ${m.textures} ${t('textures', 'texture')}${m.bones ? ` · ${m.bones} bones` : ''}` })),
        el('div', { class: 'ed-modelrow__btns' },
          el('button', { type: 'button', class: 'ed-mini', text: '↑', disabled: i === 0, title: t('Move up', 'Lên'), onClick: () => move(i, -1) }),
          el('button', { type: 'button', class: 'ed-mini', text: '↓', disabled: i === items.length - 1, title: t('Move down', 'Xuống'), onClick: () => move(i, 1) }),
          el('a', { class: 'ed-mini', href: `${locale() === 'vi' ? '/vi' : ''}/models/?m=${encodeURIComponent(m.id)}`, target: '_blank', rel: 'noopener', text: '↗', title: t('Open', 'Mở') }),
          el('button', { type: 'button', class: 'ed-mini', text: '✕', title: t('Remove from gallery (file stays in storage)', 'Gỡ khỏi gallery (file vẫn còn trong kho)'), onClick: () => { if (confirm(t(`Remove "${m.title}"?`, `Gỡ "${m.title}"?`))) void persist(items.filter((_, j) => j !== i), t('Removed ✓', 'Đã gỡ ✓')); } }),
        ));
    }) : [hint(t('No characters yet. Add a .glb below.', 'Chưa có nhân vật nào. Thêm file .glb ở dưới.'))]));
  }
  const drop = dropZone({
    accept: '.glb,model/gltf-binary', title: t('Add a character (.glb)', 'Thêm nhân vật (.glb)'), sub: t('Max 50 MB on the Free plan — compress with Draco/meshopt, 2K textures', 'Tối đa 50 MB gói Free — nén Draco/meshopt, texture 2K'),
    onFiles: async (files) => {
      const file = files[0]; if (!file) return;
      if (!/\.glb$/i.test(file.name)) { ctx.status(t('Please choose a .glb file.', 'Hãy chọn file .glb.'), true); return; }
      if (file.size > 50 * 1048576) { ctx.status(t('Over 50 MB — Supabase Free will reject it. Compress first.', 'Hơn 50 MB — Supabase Free sẽ từ chối. Hãy nén trước.'), true); return; }
      try {
        ctx.status(t('Reading the model…', 'Đang đọc mô hình…'));
        items = await publishModel(file, { title: file.name.replace(/\.glb$/i, ''), note: '' }, { onProgress: (w, f) => ctx.status(`${t('Uploading', 'Đang tải')} ${w} · ${Math.round(f * 100)}%`) });
        ctx.status(t('Published ✓ — rename it below', 'Đã đăng ✓ — đổi tên ở bên dưới')); draw();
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
