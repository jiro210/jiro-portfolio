import { GALLERY_COLLECTION_ID, sortGalleryUploads, type WorkItem } from '../lib/layout';
import { normalizeUrl } from '../lib/url';
import { locale } from '../scripts/layout-apply';
import type { Ctx } from './ctx';
import { el } from './dom';
import { button, dropZone, hint, rangeField, section, selectField, textField } from './fields';

const types = ['image/jpeg', 'image/png', 'image/webp', 'image/avif'];
const inGallery = (item: WorkItem) => item.collections?.includes(GALLERY_COLLECTION_ID);
const editableIndices = (works: WorkItem[]) => works.flatMap((item, i) => item && inGallery(item) && !item.gallery?.locked ? [i] : []);

function reorder(works: WorkItem[], from: number, to: number) {
  const indices = editableIndices(works);
  const source = indices.indexOf(from), target = indices.indexOf(to);
  if (source < 0 || target < 0 || source === target) return;
  const queue = indices.map((index) => works[index]);
  const [item] = queue.splice(source, 1);
  queue.splice(target, 0, item);
  indices.forEach((index, i) => { works[index] = queue[i]; });
}

export function moveGalleryTile(ctx: Ctx, from: number, to: number) {
  if (from === to) return;
  const seed = ctx.layout.works.items ?? ctx.seedWorks();
  const movable = editableIndices(seed);
  if (!movable.includes(from) || !movable.includes(to)) {
    ctx.status(locale() === 'vi' ? 'Không đủ chỗ trống. Hãy chọn một ô chưa khóa.' : 'Not enough space. Choose an unlocked slot.', true);
    return;
  }
  ctx.commit((layout) => {
    const works = layout.works.items ??= seed;
    reorder(works, from, to);
    (works[to].gallery ??= {}).manualOrder = true;
    layout.works.items = sortGalleryUploads(works);
  });
  ctx.select({ kind: 'gallery', index: to });
}
function validate(file: File) {
  if (!types.includes(file.type)) throw new Error('Use a JPG, PNG, WebP or AVIF image.');
  if (!file.size || file.size > 50_000_000) throw new Error('Each image must be between 1 byte and 50 MB.');
}

export function galleryPanel(ctx: Ctx, index: number) {
  const t = (en: string, vi: string) => locale() === 'vi' ? vi : en;
  const seed = ctx.seedWorks();
  const read = () => ctx.layout.works.items ?? seed;
  const indices = read().flatMap((item, i) => item && inGallery(item) ? [i] : []);
  const active = indices.includes(index) ? index : (indices[0] ?? -1);
  const item = read()[active];
  const select = (i: number) => ctx.select({ kind: 'gallery', index: i });
  const accept = types.join(',');
  const update = (name: string, change: (item: WorkItem) => void) => ctx.commit((layout) => {
    const works = layout.works.items ??= seed;
    change(works[active]);
  }, { coalesce: `gallery-${active}-${name}` });
  const doUpload = async (file: File) => {
    validate(file);
    return ctx.upload(file, 'gallery', (p) => ctx.status(`${t('Uploading', 'Đang tải')} ${file.name} · ${Math.round(p * 100)}%`));
  };
  const add = async (files: File[]) => {
    let added = -1;
    let error = '';
    try {
      files.forEach(validate);
      for (const file of files) {
        const image = await doUpload(file);
        ctx.commit((layout) => {
          const works = layout.works.items ??= seed;
          const uploaded: WorkItem = { title: file.name.replace(/\.[^.]+$/, '').replace(/[_-]+/g, ' '),
            category: '', description: '', image, video: '', links: [], collections: [GALLERY_COLLECTION_ID], gallery: { uploadedAt: Date.now() } };
          layout.works.items = sortGalleryUploads([...works, uploaded]);
          added = layout.works.items.indexOf(uploaded);
        }, { coalesce: 'gallery-import' });
      }
    } catch (e) { error = (e as Error).message; }
    if (added >= 0) select(added);
    ctx.status(error || t('Images added. Save to publish.', 'Đã thêm ảnh. Bấm Save để xuất bản.'), !!error);
  };
  const importBox = dropZone({ accept, multiple: true, title: t('Add images', 'Thêm ảnh'),
    sub: 'JPG · PNG · WebP · AVIF · 50 MB', onFiles: (files) => void add(files) });
  const movable = editableIndices(read());
  const hasLocks = indices.some((i) => read()[i].gallery?.locked);
  const list = el('div', { class: 'ed-list' }, ...indices.map((i, position) => {
    const control = button(`${position + 1}. ${read()[i].title || t('Untitled', 'Chưa có tên')}`, () => select(i), i === active ? 'is-on' : '');
    control.setAttribute('aria-pressed', String(i === active));
    const order = movable.indexOf(i);
    const up = button('↑', () => moveGalleryTile(ctx, i, movable[order - 1]));
    const down = button('↓', () => moveGalleryTile(ctx, i, movable[order + 1]));
    up.setAttribute('aria-label', t('Move up', 'Đưa ảnh lên'));
    down.setAttribute('aria-label', t('Move down', 'Đưa ảnh xuống'));
    up.disabled = order <= 0;
    down.disabled = order < 0 || order >= movable.length - 1;
    return el('div', { class: 'ed-gallery__listrow' }, control, up, down);
  }));
  const panel = el('div', { class: 'ed-panel ed-gallery' },
    section(t('Library', 'Thư viện ảnh'), importBox, indices.length ? list : hint(t('Add your first image to begin.', 'Thêm ảnh đầu tiên để bắt đầu.')),
      selectField(t('Layout', 'Bố cục'), ctx.layout.galleryLayout, [
        { value: 'mosaic', label: t('Mosaic', 'Ảnh lớn và ảnh phụ') }, { value: 'grid', label: t('Even grid', 'Lưới đều') },
        { value: 'wide', label: t('Wide feature', 'Ảnh ngang nổi bật') },
      ], (value) => {
        if (hasLocks) ctx.status(t('Unlock images before changing the grid layout.', 'Mở khóa ảnh trước khi đổi bố cục.'), true);
        else if (value !== ctx.layout.galleryLayout) ctx.commit((layout) => {
          layout.galleryLayout = value;
          for (const work of layout.works.items ?? []) if (work?.gallery) delete work.gallery.span;
        });
        ctx.rerender();
      })));
  if (!item) return panel;

  const replace = async ([file]: File[]) => {
    try {
      const image = await doUpload(file);
      const current = read().indexOf(item);
      if (current < 0) throw new Error('This item changed during upload. Select it again.');
      let orderedIndex = current;
      ctx.commit((layout) => {
        const works = layout.works.items ??= seed;
        const replacement = works[current];
        replacement.image = image;
        (replacement.gallery ??= {}).uploadedAt = Date.now();
        layout.works.items = sortGalleryUploads(works);
        orderedIndex = layout.works.items.indexOf(replacement);
      });
      select(orderedIndex);
      ctx.status(t('Image replaced. Save to publish.', 'Đã thay ảnh. Bấm Save để xuất bản.'));
    } catch (e) { ctx.status((e as Error).message, true); }
  };
  const remove = () => {
    if (item.gallery?.locked || indices.some((i) => i > active && read()[i].gallery?.locked)) {
      ctx.status(t('Unlock affected slots before removing this image.', 'Mở khóa các ô liên quan trước khi gỡ ảnh.'), true);
      return;
    }
    ctx.commit((layout) => {
      const works = layout.works.items ??= seed;
      const other = (works[active].collections ?? []).filter((id) => id !== GALLERY_COLLECTION_ID);
      if (other.length) works[active].collections = other;
      else works.splice(active, 1);
    });
    select(-1);
  };
  const crop = (key: 'cropX' | 'cropY', label: string) => rangeField(label, item.gallery?.[key] ?? 50,
    (value) => update(key, (work) => { (work.gallery ??= {})[key] = value; }), { min: 0, max: 100, step: 1 }, (n) => n + '%');
  const imageUrl = normalizeUrl(item.image || '');
  const preview = /^https?:\/\//i.test(imageUrl) ? el('img', { class: 'ed-gallery__preview', src: imageUrl, alt: item.title }) : null;
  const automaticOrder = () => {
    let next = active;
    ctx.commit((layout) => {
      const works = layout.works.items ??= seed;
      delete works[active].gallery?.manualOrder;
      layout.works.items = sortGalleryUploads(works);
      next = layout.works.items.indexOf(works[active]);
    });
    select(next);
  };
  panel.append(
    section(t('Image and position', 'Ảnh và vị trí'), preview,
      dropZone({ accept, title: t('Replace image', 'Thay ảnh'), sub: 'JPG · PNG · WebP · AVIF', onFiles: (files) => void replace(files) }),
      crop('cropX', t('Horizontal focus', 'Điểm lấy nét ngang')), crop('cropY', t('Vertical focus', 'Điểm lấy nét dọc')),
      item.gallery?.manualOrder && !item.gallery.locked ? button(t('Sort this image by upload date', 'Sắp ảnh này theo ngày tải lên'), automaticOrder) : null),
    section(t('Artwork details', 'Thông tin tác phẩm'),
      textField(t('Title (EN)', 'Tên (EN)'), item.title, (v) => update('title', (w) => { w.title = v; })),
      textField(t('Title (VI)', 'Tên (VI)'), item.gallery?.titleVi ?? '', (v) => update('title-vi', (w) => { (w.gallery ??= {}).titleVi = v; })),
      textField(t('Category', 'Danh mục'), item.category, (v) => update('category', (w) => { w.category = v; })),
      textField(t('Caption (EN)', 'Chú thích (EN)'), item.description, (v) => update('description', (w) => { w.description = v; }), { max: 400 }),
      textField(t('Caption (VI)', 'Chú thích (VI)'), item.gallery?.descriptionVi ?? '', (v) => update('description-vi', (w) => { (w.gallery ??= {}).descriptionVi = v; }), { max: 400 }),
      button(t('Remove from Gallery', 'Gỡ khỏi thư viện'), remove)));
  return panel;
}
