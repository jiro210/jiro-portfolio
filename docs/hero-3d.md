# Hero 3D ở trang chủ

Khi có file nhân vật, trang chủ tự đổi từ hero 2D sang hero 3D. **Không có file = hero 2D cũ giữ nguyên.**

## File
- `public/hero/hero.glb` (ưu tiên). Nếu không có thì dùng `public/world/character.glb`.
- Nhân vật tự được co dãn về cao 1,75 m, chân chạm sàn. Mặt nhân vật phải nhìn về **+Z** (nếu ngược, đổi `faceOffset` thành `Math.PI` trong `src/hero3d/config.ts`).
- Xuất `.glb` có bật **Animation** (mọi clip). Nén Draco/Meshopt đều dùng được.

## Camera
- Đầu trang: khung từ **trên ngực tới đầu**, nhân vật đứng bên phải.
- Cuộn xuống: camera trượt xuống và lùi ra, đến khi thấy **toàn thân** (hero được kéo dài thêm khoảng 1,35 màn hình, chỉnh `scrollScreens`).
- Chỉnh khung: `frame.top` / `frame.full` (đơn vị mét trên nhân vật), `shiftX` (đẩy nhân vật sang phải).

## Motion
Tên clip được nhận theo từ khoá (không phân biệt hoa thường):
- **Idle (lặp, trộn ngẫu nhiên):** tên chứa `idle`, `loop`, `breath`, `stand`, `wait`. Mỗi clip chạy tối thiểu ~5,5 giây rồi hoà vào clip khác (cross-fade 0,9 giây). Càng nhiều clip idle càng sống động.
- **Phản ứng khi bấm:** tên chứa `tap`, `react`, `click`, `touch`. Bấm đâu thì chạy motion đó:

| Bấm vào | Tên clip ưu tiên | 
|---|---|
| Đầu | `tap_head` |
| Ngực | `tap_chest` |
| Bụng, hông | `tap_belly` |
| Tay | `tap_arm` |
| Chân | `tap_leg` |

Thiếu clip riêng thì lấy ngẫu nhiên trong các clip `tap_*` / `react_*` còn lại. Không có clip phản ứng nào thì nhân vật chỉ nảy nhẹ. Bấm xong tự quay về idle.
- Đầu nhân vật **nhìn theo chuột** một chút nếu có bone tên chứa `head`.

Bấm vào nút, link, hay menu thì không kích hoạt motion. Trang `?edit=1` tắt hero 3D. Thêm `?hero3d=off` để tắt khi cần.
