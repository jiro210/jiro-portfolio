import { DEFAULT_SHADING, SHADING_RANGE, type Shading } from '../lib/shading';
import type { Ctx } from './ctx';
import { el } from './dom';
import { button, hint, rangeField, section } from './fields';

/** "Shading": post-production and lighting of the planets, applied live. */
export function shadingPanel(ctx: Ctx, vi: boolean, redraw: () => void) {
  const L = (v: string, e: string) => (vi ? v : e);
  const s = ctx.layout.shading;
  const apply = () => { window.dispatchEvent(new CustomEvent('portfolio:shading', { detail: ctx.layout.shading })); };
  const f = (key: keyof Shading, vn: string, en: string) => rangeField(L(vn, en), s[key], (v) => { ctx.commit((l) => { l.shading[key] = v; }); apply(); },
    { min: SHADING_RANGE[key][0], max: SHADING_RANGE[key][1], step: SHADING_RANGE[key][2] });
  return el('div', { class: 'ed-panel' },
    section(L('Ánh sáng & màu', 'Light & colour'),
      hint(L('Chỉnh trực tiếp, thấy ngay trên nền. Chỉ có tác dụng ở chế độ Full. Chỉnh xong bấm Save ở thanh trên.', 'Live: you see it on the background at once. Only used in Full quality. Choose Save in the top bar when done.')),
      f('exposure', 'Độ sáng chung', 'Overall brightness'),
      f('contrast', 'Độ tương phản (bóng đổ sâu)', 'Contrast (deeper shadows)'),
      f('saturation', 'Độ đậm màu', 'Colour saturation'),
      f('selfGlow', 'Tự phát sáng (phần tối)', 'Self-glow (night side)'),
      f('spill', 'Vầng sáng toả ra không gian', 'Light cast on the dark around')),
    section(L('Hậu kỳ', 'Post-production'),
      f('bloom', 'Bloom (toả sáng)', 'Bloom'),
      f('threshold', 'Ngưỡng bloom (cao = chỉ chỗ rất sáng)', 'Bloom threshold (high = only the brightest)'),
      f('vignette', 'Tối góc', 'Vignette'),
      f('grain', 'Hạt phim', 'Film grain'),
      f('fringe', 'Lệch màu ở góc', 'Colour fringing')),
    section(L('Chi tiết', 'Detail'),
      hint(L('Độ phân giải render hành tinh: 1 = bằng màn hình, 2 = gấp đôi rồi làm mịn (nét hơn, nặng hơn). Ảnh bề mặt 4K tự bật khi hành tinh nằm gần camera.', 'Render scale of the worlds: 1 = screen size, 2 = double then smoothed (sharper, heavier). 4K surface maps load automatically for the world near the camera.')),
      f('detail', 'Độ phân giải hành tinh', 'Planet render scale'),
      button(L('Đặt lại mặc định', 'Reset to defaults'), () => { ctx.commit((l) => { l.shading = { ...DEFAULT_SHADING }; }); apply(); redraw(); })));
}
