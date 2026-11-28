/** Inspector for the Projects page: add a project, its cover, title effect, tags, and the pictures / videos / text of its page. */
import { TITLE_FX, type ProjectBlock, type ProjectItem, type TitleFx } from '../lib/layout';
import { categories } from '../data/catalog';
import { applyTitleFx } from '../scripts/projects-render';
import { locale } from '../scripts/layout-apply';
import type { Ctx } from './ctx';
import { el } from './dom';
import { liteVideoBox } from './lite-video';
import { button, checkField, dropZone, hint, numField, section, selectField, textArea, textField } from './fields';

const FX_LABELS: Record<TitleFx, [string, string]> = {
  none: ['None', 'Không có'], rise: ['Rise', 'Trồi lên'], fade: ['Fade in', 'Hiện dần'], blur: ['Blur in', 'Rõ dần từ mờ'],
  letters: ['Letter by letter', 'Từng chữ'], glow: ['Glow', 'Phát sáng'], reveal: ['Wipe reveal', 'Quét hiện'],
};
const IMAGE = ['image/jpeg', 'image/png', 'image/webp', 'image/avif', 'image/gif'];
const VIDEO = ['video/mp4', 'video/webm', 'video/quicktime'];
let current = 0;
export const pickProject = (i: number) => { current = i; };
const csv = (s: string) => s.split(',').map((x) => x.trim()).filter(Boolean);

export function projectsPanel(ctx: Ctx): HTMLElement {
  const t = (en: string, vi: string) => (locale() === 'vi' ? vi : en);
  const items = ctx.layout.projects.items;
  if (current >= items.length) current = items.length - 1;
  const p: ProjectItem | undefined = items[current];
  const mut = (fn: (list: ProjectItem[]) => void, coalesce?: string) => ctx.commit((l) => fn(l.projects.items), { coalesce });
  const edit = (name: string, fn: (item: ProjectItem) => void) => mut((list) => fn(list[current]), `project-${current}-${name}`);
  const root = el('div', { class: 'ed-panel ed-projects' });
  const upload = async (file: File, kind: 'image' | 'video') => {
    const ok = kind === 'image' ? IMAGE : VIDEO;
    if (!ok.includes(file.type)) throw new Error(kind === 'image' ? t('Use a JPG, PNG, WebP, AVIF or GIF picture.', 'Dùng ảnh JPG, PNG, WebP, AVIF hoặc GIF.') : t('Use an MP4, WebM or MOV video.', 'Dùng video MP4, WebM hoặc MOV.'));
    if (!file.size || file.size > 50_000_000) throw new Error(t('Each file must be under 50 MB.', 'Mỗi tệp phải dưới 50 MB.'));
    return ctx.upload(file, 'projects', (f) => ctx.status(`${t('Uploading', 'Đang tải')} ${file.name} · ${Math.round(f * 100)}%`));
  };

  /* list */
  const swap = (a: number, b: number) => { mut((l) => { [l[a], l[b]] = [l[b], l[a]]; }); current = b; ctx.rerender(); };
  const rows = items.map((it, i) => el('div', { class: `ed-listrow${i === current ? ' is-on' : ''}` },
    el('button', { type: 'button', class: 'ed-listrow__name', text: `${it.title || t('Untitled', 'Chưa có tên')}${it.published ? '' : ' · ' + t('hidden', 'đang ẩn')}`, onClick: () => { current = i; ctx.rerender(); } }),
    el('button', { type: 'button', class: 'ed-mini', text: '↑', title: t('Move up', 'Lên'), disabled: i === 0, onClick: () => swap(i, i - 1) }),
    el('button', { type: 'button', class: 'ed-mini', text: '↓', title: t('Move down', 'Xuống'), disabled: i === items.length - 1, onClick: () => swap(i, i + 1) })));
  root.append(section(t('Projects', 'Dự án'),
    hint(t('One project = one character or product, with its own page. Click a cover on the page or pick one here.', 'Mỗi dự án là một nhân vật hoặc sản phẩm, có trang riêng. Bấm ảnh bìa trên trang hoặc chọn ở đây.')),
    ...rows,
    button(t('＋ New project', '＋ Dự án mới'), () => {
      // the page address is fixed when the project is created (title + a short unique code), so later renames never break links
      const id = 'p' + Date.now().toString(36);
      mut((l) => { l.push({ id, slug: `project-${id.slice(-5)}`, title: t('New project', 'Dự án mới'), titleFx: 'rise', summary: '', cover: '', tags: [], blocks: [], published: false }); });
      current = ctx.layout.projects.items.length - 1;
      ctx.rerender();
    }, 'is-primary')));
  if (!p) return root;

  /* cover */
  const coverBox = el('div', { class: 'ed-projects__cover' });
  if (p.cover) coverBox.append(el('img', { class: 'ed-gallery__preview', src: p.cover, alt: p.title }));
  else if (p.coverVideo) coverBox.append(el('video', { class: 'ed-gallery__preview', src: p.coverVideo, muted: true, loop: true, autoplay: true, playsinline: true }));
  root.append(section(t('Cover (shown in the grid)', 'Ảnh bìa (hiện ở lưới)'), coverBox,
    dropZone({ accept: [...IMAGE, ...VIDEO].join(','), title: t('Add cover picture or video', 'Thêm ảnh hoặc video bìa'), sub: 'JPG · PNG · WebP · MP4 · WebM · 50 MB', onFiles: async ([f]) => {
      try {
        const url = await upload(f, VIDEO.includes(f.type) ? 'video' : 'image');
        edit('cover', (it) => { if (VIDEO.includes(f.type)) { it.coverVideo = url; } else { it.cover = url; } });
        ctx.status(t('Cover added. Save to publish.', 'Đã thêm ảnh bìa. Bấm Save để xuất bản.')); ctx.rerender();
      } catch (e) { ctx.status((e as Error).message, true); }
    } }),
    p.coverVideo && !p.cover ? liteVideoBox(ctx, { url: p.coverVideo, folder: 'projects', get: () => p.coverVideoLite, set: (lite) => edit('coverlite', (it) => { it.coverVideoLite = lite; }) }) : null,
    p.cover || p.coverVideo ? button(t('Remove cover', 'Gỡ ảnh bìa'), () => { edit('cover', (it) => { it.cover = ''; it.coverVideo = undefined; it.coverVideoLite = undefined; }); ctx.rerender(); }) : null));

  /* title + effect */
  const demo = el('h3', { class: 'pv-title', style: 'font-size:34px;text-align:center;margin:6px 0 10px;min-height:1.2em' });
  const play = () => { applyTitleFx(demo, locale() === 'vi' && p.titleVi ? p.titleVi : p.title, p.titleFx); void demo.offsetWidth; };
  play();
  root.append(section(t('Title', 'Tên dự án'),
    textField(t('Title (EN)', 'Tên (EN)'), p.title, (v) => { edit('title', (it) => { it.title = v; }); play(); }, { max: 80 }),
    textField(t('Title (VI)', 'Tên (VI)'), p.titleVi ?? '', (v) => { edit('title-vi', (it) => { it.titleVi = v || undefined; }); play(); }, { max: 80 }),
    selectField(t('Title effect', 'Hiệu ứng chữ tiêu đề'), p.titleFx, TITLE_FX.map((v) => ({ value: v, label: FX_LABELS[v][locale() === 'vi' ? 1 : 0] })),
      (v) => { edit('titlefx', (it) => { it.titleFx = v; }); play(); }),
    demo, button(t('▶ Replay effect', '▶ Xem lại hiệu ứng'), play),
    hint(t('The effect plays when a visitor opens the project page.', 'Hiệu ứng chạy khi khách mở trang dự án.'))));

  /* info + tags */
  const tagHint = [...new Set(items.flatMap((x) => x.tags))].filter((x) => !p.tags.includes(x));
  root.append(section(t('Details & tags', 'Thông tin & tag'),
    textArea(p.summary, (v) => edit('summary', (it) => { it.summary = v; }), { rows: 3, placeholder: t('Short summary (EN)', 'Mô tả ngắn (EN)') }),
    textArea(p.summaryVi ?? '', (v) => edit('summary-vi', (it) => { it.summaryVi = v || undefined; }), { rows: 3, placeholder: t('Short summary (VI)', 'Mô tả ngắn (VI)') }),
    textField(t('Tags (comma separated)', 'Tag (cách nhau bằng dấu phẩy)'), p.tags.join(', '), (v) => edit('tags', (it) => { it.tags = csv(v).slice(0, 12); }), { max: 200, placeholder: 'Anime, Character, Blender' }),
    tagHint.length ? hint(t('Used before: ', 'Đã dùng: ') + tagHint.slice(0, 12).join(', ')) : null,
    selectField(t('Category', 'Lĩnh vực'), p.category ?? '', [{ value: '', label: '—' }, ...categories.map((c) => ({ value: c as string, label: c }))], (v) => edit('category', (it) => { it.category = v || undefined; })),
    textField(t('Your role', 'Vai trò của bạn'), p.role ?? '', (v) => edit('role', (it) => { it.role = v || undefined; }), { max: 80, placeholder: 'Modeling, texturing…' }),
    textField(t('Software (comma separated)', 'Phần mềm (cách nhau bằng dấu phẩy)'), (p.software ?? []).join(', '), (v) => edit('software', (it) => { it.software = csv(v).slice(0, 12); }), { max: 200 }),
    numField(t('Year', 'Năm'), p.year ?? new Date().getFullYear(), (v) => edit('year', (it) => { it.year = Math.round(v); }), { min: 1990, max: 2100 })));

  /* page content */
  const move = (i: number, d: number) => { mut((l) => { const b = l[current].blocks; [b[i], b[i + d]] = [b[i + d], b[i]]; }); ctx.rerender(); };
  const blockRow = (b: ProjectBlock, i: number) => {
    const head = el('div', { class: 'ed-block__head' },
      el('b', { text: b.type === 'image' ? t('Picture', 'Ảnh') : b.type === 'video' ? 'Video' : t('Text', 'Chữ') }),
      el('span', { class: 'ed-block__tools' },
        el('button', { type: 'button', class: 'ed-mini', text: '↑', disabled: i === 0, onClick: () => move(i, -1) }),
        el('button', { type: 'button', class: 'ed-mini', text: '↓', disabled: i === p.blocks.length - 1, onClick: () => move(i, 1) }),
        el('button', { type: 'button', class: 'ed-mini', text: '✕', title: t('Remove', 'Xóa'), onClick: () => { mut((l) => { l[current].blocks.splice(i, 1); }); ctx.rerender(); } })));
    const setBlock = (name: string, fn: (blk: ProjectBlock) => void) => edit(`b${i}-${name}`, (it) => fn(it.blocks[i]));
    if (b.type === 'text') return el('div', { class: 'ed-block' }, head,
      textArea(b.text, (v) => setBlock('text', (blk) => { if (blk.type === 'text') blk.text = v; }), { rows: 4, placeholder: 'EN' }),
      textArea(b.textVi ?? '', (v) => setBlock('textvi', (blk) => { if (blk.type === 'text') blk.textVi = v || undefined; }), { rows: 4, placeholder: 'VI' }));
    return el('div', { class: 'ed-block' }, head,
      b.type === 'image' ? el('img', { class: 'ed-gallery__preview', src: b.url, alt: '' }) : el('video', { class: 'ed-gallery__preview', src: b.url, muted: true, controls: true, preload: 'metadata' }),
      b.type === 'video' ? liteVideoBox(ctx, { url: b.url, folder: 'projects', get: () => b.lite, set: (lite) => setBlock('lite', (blk) => { if (blk.type === 'video') blk.lite = lite; }) }) : null,
      textField(t('Caption', 'Chú thích'), b.caption ?? '', (v) => setBlock('cap', (blk) => { if (blk.type !== 'text') blk.caption = v || undefined; }), { max: 200 }));
  };
  const addFiles = async (files: File[]) => {
    let error = '';
    for (const f of files) {
      try {
        const kind = VIDEO.includes(f.type) ? 'video' : 'image';
        const url = await upload(f, kind);
        mut((l) => { l[current].blocks.push({ type: kind, url }); });
      } catch (e) { error = (e as Error).message; }
    }
    ctx.status(error || t('Added. Save to publish.', 'Đã thêm. Bấm Save để xuất bản.'), !!error);
    ctx.rerender();
  };
  root.append(section(t('Page content (top to bottom)', 'Nội dung trang (từ trên xuống)'),
    ...(p.blocks.length ? p.blocks.map(blockRow) : [hint(t('Empty. Add pictures, videos and text below.', 'Chưa có gì. Thêm ảnh, video và chữ bên dưới.'))]),
    dropZone({ accept: [...IMAGE, ...VIDEO].join(','), multiple: true, title: t('Add pictures or videos', 'Thêm ảnh hoặc video'), sub: 'JPG · PNG · WebP · GIF · MP4 · WebM · 50 MB', onFiles: (f) => void addFiles(f) }),
    button(t('＋ Add text block', '＋ Thêm khối chữ'), () => { mut((l) => { l[current].blocks.push({ type: 'text', text: '' }); }); ctx.rerender(); })));

  /* publish */
  root.append(section(t('Publish', 'Xuất bản'),
    checkField(t('Visible to visitors', 'Hiển thị cho khách'), p.published, (v) => { edit('pub', (it) => { it.published = v; }); ctx.rerender(); }),
    hint(t('Hidden projects only show to you while editing. Press Save in the top bar to apply.', 'Dự án đang ẩn chỉ hiện với bạn khi chỉnh sửa. Bấm Save ở thanh trên để áp dụng.')),
    el('a', { class: 'ed-btn', href: `${locale() === 'vi' ? '/vi' : ''}/work/${p.slug}`, text: t('Open project page ↗', 'Mở trang dự án ↗') }),
    button(t('Delete project', 'Xóa dự án'), () => {
      if (!confirm(t('Delete this project and its page?', 'Xóa dự án này và trang của nó?'))) return;
      mut((l) => { l.splice(current, 1); }); current = Math.max(0, current - 1); ctx.rerender();
    })));
  return root;
}
