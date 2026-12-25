# Câu chuyện 3D tương tác (`/world`)

Luồng đầy đủ: màn hình loading của web → chạy tới 100% → nút **Nhấn để vào / Press to enter** → **màn hình loading thứ hai** (nạp thế giới 3D) → hành lang tối, bóng đèn sáng, nhân vật nhặt đèn → đi thẳng dọc hành lang (W), hai bên tường chỉ có **tranh** → cánh cửa cuối hành lang mở ra **căn phòng ngang** (đi trái/phải bằng A/D, có tủ sách, tranh, bàn, **điện thoại bàn = Liên hệ**) → **cánh cửa bên tay phải** của phòng dẫn ra web chính.
Nút **Vào web chính · Skip** ở trên cùng và cánh cửa bên phải đều dẫn về trang chủ (`WORLD.skipHref`). Nút **Bỏ qua** ở màn hình loading đầu thì vào thẳng web, không qua thế giới 3D.
Chỉ trang chủ có nút "Nhấn để vào"; thêm `?world=0` để tắt. Quay lại `/world` trong cùng một lần truy cập thì bỏ qua đoạn nhặt đèn (thêm `?intro` để xem lại).


Trang thử: `https://www.jiro.id.vn/world/` (hoặc `localhost:4321/world/` khi chạy `pnpm dev`).
Chưa có file của bạn thì trang dùng **hành lang tạm + nhân vật tạm** để thử camera, đi lại, va chạm, tương tác.

## Bỏ file vào đâu
| File | Chỗ để | Ghi chú |
|---|---|---|
| Phòng ngang | `public/world/room.glb` | 1 file `.glb`, mặt trước nhìn về **+Z**, đi ngang theo **X** (tên: `COL_*`, `BOUNDS`, `SPAWN`, `HS_works/models/gallery/about`, `HS_contact` = điện thoại bàn, `DOOR` + `HS_exit` = cửa bên phải ra web) |
| Hành lang | `public/world/corridor.glb` | 1 file `.glb`, đơn vị **mét**, trục **Y hướng lên**, hành lang chạy dọc **Z** (xem bảng đặt tên bên dưới) |
| Tranh | `public/world/art/xxx.webp` | điền đường dẫn và tiêu đề vào `WORLD.paintings` trong `config.ts` (để trống `src` thì dùng tranh tạm) |
| Nhân vật | `public/world/character.glb` | có rig + animation, tự co về cao 1,7 m (đổi trong `src/world/config.ts`) |

Có file thì trang tự dùng, không cần sửa code. Không có thì dùng bản tạm.

## Cách đặt tên trong Blender (hành lang; phòng ngang dùng chung quy ước, xem bảng trên)
Hành lang chạy dọc theo trục **Z**: chỗ bắt đầu ở **+Z** (gần camera), cánh cửa ở đầu **−Z** (xa). Đặt đúng tên, xuất `.glb`, trang sẽ tự nhận:

| Tên object | Là gì | Tác dụng |
|---|---|---|
| `COL_xxx` | mesh/hộp bất kỳ | vùng chặn, nhân vật không đi xuyên qua (tự ẩn khi chạy) |
| `BOUNDS` | 1 hộp | vùng nhân vật được đi (tự ẩn) |
| `SPAWN` | empty | chỗ nhân vật đứng lúc bắt đầu |
| `LAMP` | object | cây đèn nhân vật đi lại nhặt lên. Con của nó tên `BULB` là phần bóng đèn sáng |
| `PT_1`, `PT_2`… | empty | đặt ngay giữa mỗi bức tranh, theo thứ tự từ gần tới xa. Tranh thứ n lấy ảnh và tiêu đề ở `WORLD.paintings[n-1]` |
| `HS_contact` | empty | (phòng) đặt ngay chiếc **điện thoại bàn** → trang Liên hệ |
| `HS_works` `HS_models` `HS_gallery` `HS_about` | empty (tuỳ chọn) | (phòng) điểm tương tác dẫn sang tab tương ứng |
| `STAND_contact`… | empty (tuỳ chọn) | chỗ nhân vật đứng khi dùng điểm đó |
| `DOOR` | object | cánh cửa cuối hành lang. Gốc xoay (origin) đặt ở bản lề, cửa mở quanh trục Y |
| `HS_door` (hành lang) / `HS_exit` (phòng) | empty | chỗ bấm cửa. Ở hành lang: cửa mở, vào **phòng ngang**. Ở phòng: cửa bên phải, ra **web chính** |

Mọi thứ đều **không bắt buộc**: người xem cứ đi thẳng rồi qua cửa, không bị ép chạm vào tranh hay điện thoại.

Đèn của Blender (point, spot, sun) xuất theo `KHR_lights_punctual`. Nếu quá sáng hoặc quá tối, đổi `light.glbLightGain` trong `config.ts`.
Bóng đổ: bật **Cast/Receive Shadow** tự động cho mọi mesh. Muốn đẹp thì bake lightmap vào texture trước.

## Nhân vật: tên animation
Trang tìm clip theo tên chứa các từ sau (không phân biệt hoa thường):
- đứng yên: `idle` hoặc `stand`
- đi: `walk`
- chạy: `run` (giữ Shift)
- tương tác, nhặt đèn: `interact`, `pickup`, `grab` hoặc `use` (chạy 1 lần)

Thiếu clip nào thì bỏ qua clip đó. Xương bàn tay phải có tên chứa `RightHand`, `hand_r` hoặc `hand.R` thì đèn sẽ cầm đúng tay, không thì gắn ở người.
Nếu nhân vật quay sai hướng, đổi `character.faceOffset` (đơn vị radian, `3.1416` = quay ngược).

## Xuất từ Blender
`File → Export → glTF 2.0 (.glb)`: bật **Apply Modifiers**, **Lights** (Punctual), **Animation** (nhân vật), nén **Draco** hoặc dùng meshopt cho nhẹ. Texture nên ≤ 2048 px.
Dung lượng gợi ý: hành lang ≤ 15 MB, nhân vật ≤ 8 MB.

## Điều khiển
`W` đi tới (về phía xa), `S` lùi, `A` `D` nhích ngang, `Shift` chạy (cũng dùng được phím mũi tên). Click vào điểm sáng hoặc nhấn `E` khi đứng gần để tương tác, nhân vật tự đi tới điểm đó.
Thêm `?nav=0` vào đường dẫn để thử mà không bị chuyển trang, `?intro` để xem lại cảnh mở đầu.

## Cảnh mở đầu
Hành lang tối → bóng đèn nhấp nháy rồi sáng → nhân vật đi tới nhặt đèn → bắt đầu cho điều khiển. Có nút **Skip**, tự bỏ qua nếu đã xem trong phiên hoặc máy bật giảm chuyển động.

## Chỉnh nhanh
Mọi thứ nằm trong `src/world/config.ts`: tốc độ đi, độ cao và khoảng cách camera, độ bám theo, độ zoom, bloom, màu đèn, tên các điểm tương tác và đích đến.
Chế độ **HD** (nút HD của web) tắt bloom, bóng mềm và giảm độ phân giải để chạy mượt trên máy yếu.

## Cốt truyện trong phòng ngang
Bản phòng tạm hiện có: **4 mảnh ký ức** bay lơ lửng (nhặt bằng cách bấm) → **tấm gương vỡ** lành lại và phản chiếu nhân vật → **điện thoại bàn** đổ chuông → bấm để nghe lời nhắn và nút sang trang Liên hệ → cửa bên phải ra web. Không bắt buộc: có thể đi thẳng ra cửa.
Lời thoại nằm ở `WORLD.story` trong `src/world/config.ts` (đang là câu trung tính, bạn thay bằng lời của bạn).
Với `room.glb` riêng, các điểm cốt truyện (mảnh ký ức, gương) hiện chỉ có ở phòng tạm; `HS_contact` (điện thoại) và `HS_exit` (cửa) vẫn dùng được.
