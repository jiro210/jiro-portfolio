# Câu chuyện 3D tương tác (`/world`)

Cốt truyện: hành lang tối → bóng đèn sáng → nhân vật nhặt đèn → đi dọc hành lang xem tranh trên tường → tới cuối mở cửa → vào căn phòng lớn (có các điểm tương tác dẫn sang tab của web). Nút **Vào web chính · Skip** ở trên cùng nhảy thẳng về trang chủ (`WORLD.skipHref`).
Trong cùng một lần truy cập, quay lại `/world` sẽ vào thẳng căn phòng lớn. Muốn xem lại từ đầu: thêm `?intro`.


Trang thử: `https://www.jiro.id.vn/world/` (hoặc `localhost:4321/world/` khi chạy `pnpm dev`).
Chưa có file của bạn thì trang dùng **phòng tạm + nhân vật tạm** để thử camera, đi lại, va chạm, tương tác.

## Bỏ file vào đâu
| File | Chỗ để | Ghi chú |
|---|---|---|
| Hành lang | `public/world/corridor.glb` | cùng quy ước với phòng, thêm `PT_1…` (đứng trước mỗi bức tranh, theo thứ tự trái → phải), `DOOR` (cánh cửa, gốc xoay đặt ở bản lề), `HS_door` (chỗ dùng cửa), `LAMP`, `SPAWN`, `BOUNDS`, `COL_*` |
| Tranh | `public/world/art/xxx.webp` | điền đường dẫn và tiêu đề vào `WORLD.paintings` trong `config.ts` (để trống `src` thì dùng tranh tạm) |
| Phòng | `public/world/room.glb` | 1 file `.glb` duy nhất, đơn vị **mét**, trục **Y hướng lên**, mặt trước nhìn về **+Z** |
| Nhân vật | `public/world/character.glb` | có rig + animation, tự co về cao 1,7 m (đổi trong `src/world/config.ts`) |
| Video mở đầu (tuỳ chọn) | `public/world/intro.mp4` | rồi điền đường dẫn vào `WORLD.introVideo` trong `config.ts` |

Có file thì trang tự dùng, không cần sửa code. Không có thì dùng bản tạm.

## Cách đặt tên trong Blender (phòng)
Đặt đúng tên, xuất ra `.glb`, trang sẽ tự nhận:

| Tên object | Là gì | Tác dụng |
|---|---|---|
| `COL_xxx` | mesh/hộp bất kỳ | vùng chặn, nhân vật không đi xuyên qua (tự ẩn khi chạy) |
| `BOUNDS` | 1 hộp | vùng nhân vật được đi (tự ẩn) |
| `SPAWN` | empty | chỗ nhân vật đứng lúc bắt đầu |
| `LAMP` | object | cây đèn nhân vật đi lại nhặt lên. Con của nó tên `BULB` là phần bóng đèn sáng |
| `HS_works` `HS_models` `HS_gallery` `HS_about` `HS_contact` | empty | điểm tương tác, đặt ngay vật thể (tủ sách, cửa, kệ…). Mỗi cái dẫn sang một tab |
| `STAND_models`… | empty (tuỳ chọn) | chỗ nhân vật đứng khi dùng điểm đó. Bỏ trống thì đứng phía trước 1,2 m |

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
Dung lượng gợi ý: phòng ≤ 15 MB, nhân vật ≤ 8 MB.

## Điều khiển
`W A S D` hoặc phím mũi tên để đi, `Shift` chạy, click vào điểm sáng hoặc nhấn `E` khi đứng gần để tương tác. Nhân vật tự đi tới điểm đó rồi mới chuyển trang.
Thêm `?nav=0` vào đường dẫn để thử mà không bị chuyển trang, `?intro` để xem lại cảnh mở đầu.

## Cảnh mở đầu
Hành lang tối → bóng đèn nhấp nháy rồi sáng → phòng sáng dần → nhân vật đi tới nhặt đèn → bắt đầu cho điều khiển. Có nút **Skip**, tự bỏ qua nếu đã xem trong phiên hoặc máy bật giảm chuyển động.

## Chỉnh nhanh
Mọi thứ nằm trong `src/world/config.ts`: tốc độ đi, độ cao và khoảng cách camera, độ bám theo, độ zoom, bloom, màu đèn, tên các điểm tương tác và đích đến.
Chế độ **HD** (nút HD của web) tắt bloom, bóng mềm và giảm độ phân giải để chạy mượt trên máy yếu.
