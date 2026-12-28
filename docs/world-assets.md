# Câu chuyện 3D góc nhìn thứ nhất (`/world`)

Luồng: loading của web → **Nhấn để vào** → loading thứ hai (nhân vật tựa tường) → nhân vật tới gần, chìa tay rồi kéo
dọc hành lang mưa sấm (giật ra được, khi đó nhân vật chỉ đợi và dẫn đường) → cửa lớn, hỏi "Bạn sẵn sàng chưa?"
(có lựa chọn không tham gia) → kéo vào phòng, cửa đóng → giải đố → mở cửa thoát → web chính.
Nút **Vào web** ở góc trên luôn bỏ qua được.

Điều khiển: WASD và kéo chuột, `E` tương tác, `Space` nhảy, `C` cúi, `Z` nằm. Điện thoại: cần gạt và ba nút.

Địa chỉ thử: `?nav=0` không chuyển trang khi hết truyện, `?debug` hiện trạng thái và fps, `?lang=en`,
`?draft=1` dùng bản nháp từ trang admin, `#hoi2` vào thẳng phòng.

## Chỉnh nội dung: `/admin/story`
Animation từng tương tác, lời thoại, câu đố, manh mối và mật mã, tranh, nhịp chơi, file bàn tay.
Lưu vào bảng `site_settings`, khóa `story` (chỉ phần khác mặc định). File tải lên nằm ở `media/story/`.
Mở từ nút **Story 3D** trên thanh của trình chỉnh web.

## Mã
| Chỗ | Việc |
|---|---|
| `src/story/data/story-data.ts` | mặc định: khe animation, lời thoại, câu đố, manh mối; ghép với phần admin lưu |
| `src/story/content.js` | nạp nội dung từ Supabase hoặc bản nháp |
| `src/story/core/logic.js` | luật thuần (chờ, va chạm, giật tay, nhảy, chọn vật bấm E, mã khóa, gợi ý) |
| `src/story/companion.js` | hành vi nhân vật theo trạng thái, đường ghé tranh, đi quanh phòng |
| `src/story/social.js` | va phải, chạm vào người, trò chuyện, chủ động hỏi, phản ứng theo tư thế |
| `src/story/puzzle.js` | đồ vật, túi đồ, chuỗi câu đố |
| `src/story/hands.js` | bàn tay phải của người chơi và đồ đang cầm |
| `src/story/char/` | `CharacterAnimController`, nạp clip `.glb`/`.fbx`, pose tạm |
| `src/story/world/scene.js` | hành lang và phòng bằng hình khối |

## Thay bằng đồ thật
- **Animation:** tải ở `/admin/story`, danh sách khe ở [world-animation-brief.md](world-animation-brief.md).
- **Nhân vật:** `public/world/story-mc.glb` (đang là Mixamo Y Bot, đơn vị cm, code thu 0,01). Tên xương như Mixamo,
  bỏ tiền tố `mixamorig`. Clip đi phải In-Place; tốc độ tự nhiên ghi ở `WALK_CLIP` (m/s).
  Khi có model của bạn, xóa dòng tô đè màu trong `CharacterAnimController.load()`.
- **Hành lang, phòng:** hiện dựng trong `scene.js`; chưa nạp `.glb`. Cần nối thêm khi có file.
- `public/world/character.glb` chỉ còn dùng cho nhân vật ở trang chủ.

## Kiểm tra
    node --test tests/story/*.test.mjs
    pnpm build && pnpm preview --port 4399 --host 127.0.0.1 &
    node tests/story/e2e.cjs d      # d desktop, m điện thoại dọc, l điện thoại ngang (cần Playwright)
    node tests/story/admin.cjs      # trang admin, Supabase được giả lập
