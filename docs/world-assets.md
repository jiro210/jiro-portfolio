# Câu chuyện 3D góc nhìn thứ nhất (`/world`)

Luồng: loading của web → **Nhấn để vào** → loading thứ hai (nhân vật tựa tường) → hành lang mưa sấm, đi theo nhân vật
(ghé ngắm tranh) → cửa lớn, hỏi "Bạn sẵn sàng chưa?" → nắm tay kéo vào phòng → phòng ngủ giải đố (4 mảnh giấy,
hộp khóa, chìa đồng) → cửa thoát → web chính. Nút **Vào web** ở góc trên luôn bỏ qua được.

Địa chỉ thử: `?nav=0` không chuyển trang khi hết truyện, `?debug` hiện trạng thái và fps, `?lang=en`, `#hoi2` vào thẳng phòng.

## Mã
| Chỗ | Việc |
|---|---|
| `src/story/core/logic.js` | luật thuần (chờ, va chạm, chọn vật bấm E, thái độ, mã khóa, gợi ý) |
| `src/story/core/story.js` | lời thoại nói chuyện và mảnh giấy (Việt / Anh) |
| `src/story/companion.js` | hành vi nhân vật theo trạng thái, đường ghé tranh (`ROUTE`) |
| `src/story/social.js` | hỏi chuyện, vỗ vai, va phải (`REACT`: động tác, thời lượng, lời thoại) |
| `src/story/char/` | `CharacterAnimController` và pose tạm dựng bằng code |
| `src/story/world/scene.js` | hành lang và phòng bằng hình khối |

## Thay bằng đồ thật
- **Tranh:** bỏ ảnh vào `public/world/art/`, điền `WORLD.paintings` trong `src/world/config.ts`.
- **Nhân vật:** `public/world/story-mc.glb` (đang là Mixamo Y Bot). Tên xương như Mixamo, bỏ tiền tố `mixamorig`.
  Clip `MC_Idle_Base`, `MC_Walk_Guide` (In-Place; tốc độ tự nhiên ghi ở `WALK_CLIP`, m/s). Model đơn vị cm (code thu 0,01).
  Khi có model của bạn, xóa dòng tô đè màu trong `CharacterAnimController.load()`.
- **Hành lang, phòng:** hiện dựng trong `scene.js`; chưa nạp `.glb`. Cần nối thêm khi có file.
- `public/world/character.glb` chỉ còn dùng cho nhân vật ở trang chủ.

## Kiểm tra
    node --test tests/story/logic.test.mjs
    pnpm build && pnpm preview --port 4399 --host 127.0.0.1 &
    node tests/story/e2e.cjs d      # desktop; đổi d thành m cho điện thoại giả lập (cần Playwright)
