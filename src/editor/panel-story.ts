/** Inspector for the /story page: the real character pictures that replace the placeholder silhouette. */
import type { Ctx } from './ctx';
import { el } from './dom';
import { locale } from '../scripts/layout-apply';
import { button, dropZone, hint, section } from './fields';

const IMAGE = ['image/png', 'image/webp', 'image/avif'];

export function storyPanel(ctx: Ctx): HTMLElement {
  const t = (en: string, vi: string) => (locale() === 'vi' ? vi : en);
  const root = el('div', { class: 'ed-panel' });
  const slot = (key: 'full' | 'bust', title: string, note: string) => {
    const url = ctx.layout.story[key];
    return section(title,
      hint(note),
      url ? el('img', { class: 'ed-gallery__preview', src: url, alt: title }) : hint(t('Nothing yet: the page shows a placeholder silhouette.', 'Chưa có: trang đang hiện hình bóng tạm.')),
      dropZone({
        accept: IMAGE.join(','), title: t('Add picture', 'Thêm ảnh'), sub: 'PNG · WebP · AVIF · 20 MB',
        onFiles: async ([f]) => {
          if (!IMAGE.includes(f.type)) { ctx.status(t('Use a transparent PNG, WebP or AVIF picture.', 'Dùng ảnh PNG, WebP hoặc AVIF nền trong suốt.'), true); return; }
          if (!f.size || f.size > 20_000_000) { ctx.status(t('The picture must be under 20 MB.', 'Ảnh phải dưới 20 MB.'), true); return; }
          try {
            const next = await ctx.upload(f, 'story', (p) => ctx.status(`${t('Uploading', 'Đang tải')} ${f.name} · ${Math.round(p * 100)}%`));
            ctx.commit((l) => { l.story[key] = next; });
            ctx.rerender();
          } catch (e) { ctx.status((e as Error).message, true); }
        },
      }),
      url ? button(t('Remove picture', 'Gỡ ảnh'), () => { ctx.commit((l) => { l.story[key] = ''; }); ctx.rerender(); }) : null);
  };
  root.append(
    hint(t('These pictures replace the placeholder on the cinematic page (/story). Use a transparent background. Save to publish.', 'Các ảnh này thay hình bóng tạm ở trang điện ảnh (/story). Dùng nền trong suốt. Bấm Lưu để đăng.')),
    slot('full', t('Standing character (full body)', 'Nhân vật đứng (toàn thân)'), t('Tall picture, head at the top, feet at the bottom (about 2:5). Used in acts I–II.', 'Ảnh dọc, đầu ở trên, chân ở dưới (tỉ lệ khoảng 2:5). Dùng ở Hồi I–II.')),
    slot('bust', t('Chest-up character (final page)', 'Nhân vật bán thân (trang cuối)'), t('Chest-up picture, arms crossed if you have it. Shown on the right of "Let\'s work together".', 'Ảnh bán thân, khoanh tay nếu có. Hiện bên phải "Let\'s work together".')),
  );
  return root;
}
