import { BODIES, BODY_LABEL, defaultJourney, SCENE_KEYS, SCENE_LABEL } from '../lib/journey';
import type { Ctx } from './ctx';
import { el } from './dom';
import { button, hint, section, selectField } from './fields';

/** "Journey": which world each page flies to, which way the camera travels, and how it jumps. */
export function journeyPanel(ctx: Ctx, vi: boolean, redraw: () => void) {
  const L = (v: string, e: string) => (vi ? v : e);
  const j = ctx.layout.journey;
  const apply = () => { window.dispatchEvent(new CustomEvent('portfolio:journey', { detail: ctx.layout.journey })); };
  const order = j.direction === 'inward' ? [...BODIES].reverse() : BODIES;      // the list reads in the order of travel
  const lbl = (b: (typeof BODIES)[number]) => BODY_LABEL[b][vi ? 'vi' : 'en'];

  return el('div', { class: 'ed-panel' },
    section(L('Hành trình qua hệ Mặt Trời', 'Journey through the solar system'),
      hint(L('Mỗi trang là một điểm dừng. Camera bay thẳng tới hành tinh của trang đó; hành tinh đã bay qua sẽ rời khỏi khung hình, những hành tinh phía trước hiện nhỏ ở xa. Chỉnh xong bấm Save ở thanh trên.', 'Each page is a stop. The camera flies straight to that page\'s world; worlds already passed leave the frame, the ones ahead hang small in the distance. Choose Save in the top bar when done.')),
      selectField(L('Chiều bay', 'Direction'), j.direction, [
        { value: 'inward', label: L('Từ ngoài vào: Diêm Vương → Mặt Trời', 'Inward: Pluto → Sun') },
        { value: 'outward', label: L('Từ trong ra: Mặt Trời → Diêm Vương', 'Outward: Sun → Pluto') },
      ], (v) => { ctx.commit((l) => { l.journey = defaultJourney(v, l.journey.mode); }); apply(); redraw(); }),
      selectField(L('Kiểu nhảy giữa các trang', 'How it jumps between pages'), j.mode, [
        { value: 'fly', label: L('Bay êm (lướt qua các hành tinh ở giữa)', 'Smooth flight (glides past the worlds in between)') },
        { value: 'warp', label: L('Hold to warp: bẻ cong không gian, phóng tới hành tinh kế', 'Hold-to-warp: bends space and launches at the next world') },
      ], (v) => { ctx.commit((l) => { l.journey.mode = v; }); apply(); })),
    section(L('Điểm dừng của từng trang', 'Stop for each page'),
      hint(L('Danh sách xếp theo thứ tự đường bay. Đổi chiều bay sẽ đặt lại các điểm dừng mặc định theo chiều đó.', 'The list follows the order of travel. Changing the direction resets the stops to that direction\'s defaults.')),
      ...SCENE_KEYS.map((k) => selectField(SCENE_LABEL[k][vi ? 'vi' : 'en'], j.stops[k], order.map((b) => ({ value: b, label: lbl(b) })), (v) => { ctx.commit((l) => { l.journey.stops[k] = v; }); apply(); })),
      button(L('Đặt lại điểm dừng mặc định', 'Reset the stops'), () => { ctx.commit((l) => { l.journey = defaultJourney(l.journey.direction, l.journey.mode); }); apply(); redraw(); })));
}
