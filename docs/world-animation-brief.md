# Animation Brief cho /world (58 khe)

Tải file ở `/admin/story`, tab Animation. Khe nào chưa có file vẫn chạy bằng clip có sẵn hoặc dáng tạm.

## Quy chuẩn chung
- **30 fps** cố định. Số frame là gợi ý; code tự lấy đúng độ dài file.
- **Xương:** Mixamo (có hoặc không tiền tố `mixamorig`). Đèn gắn vào tay phải của nhân vật (`Socket_RightHand`).
- **Đi bộ:** In-Place. Các clip khác cũng để In-Place, không dời gốc.
- **One-shot:** code tự chạy `LoopOnce` + `clampWhenFinished`.
- **UpperBody** (code đang lọc): Spine, Neck, Head, hai vai, hai tay. Chân và Hips giữ theo lớp đứng/đi bên dưới.
- **Một file nhiều clip:** đặt tên clip đúng bằng tên khe thì trang admin tự chọn.
- **Tay người chơi** (`Player_*`): gộp chung một file `.glb` bàn tay phải, tải ở tab Cài đặt.

## Di chuyển (2)

| Tên clip | Động tác | Dùng khi | Loại | Layer | Frame | Blend | Event / Seam |
|---|---|---|---|---|---|---|---|
| `MC_Idle_Base` | Đứng chờ | mọi lúc đứng yên | Loop | FullBody | 120 | 0.3s | - |
| `MC_Walk_Guide` | Đi bộ | mọi lúc di chuyển (in-place) | Loop | FullBody | 33 | 0.3s | frame cuối khớp frame đầu |

## Cốt truyện (17)

| Tên clip | Động tác | Dùng khi | Loại | Layer | Frame | Blend | Event / Seam |
|---|---|---|---|---|---|---|---|
| `MC_Wake_Lean` | Tựa tường ngủ gật | trong lúc tải | Loop | FullBody | 90 | 0.3s | cuối khớp đầu MC_Idle_Base |
| `MC_Reach_Offer` | Chìa tay trước khi kéo | mở mắt xong, tới sát người chơi | One-shot | UpperBody | 30 | 0.25s | - |
| `MC_Pull_Player` | Vừa đi vừa kéo tay | đoạn kéo ở đầu hành lang | Loop | UpperBody | 90 | 0.3s | - |
| `MC_Freed_Puzzled` | Quay lại thắc mắc | người chơi giật tay ra | One-shot | FullBody | 75 | 0.25s | - |
| `MC_Look_Painting` | Ngắm tranh | dừng ở khung tranh | Loop | UpperBody | 90 | 0.3s | - |
| `MC_Pick_Lantern` | Cúi nhặt đèn | giữa hành lang | One-shot | FullBody | 80 | 0.25s | frame 39: đèn vào Socket_RightHand; cuối là tư thế cầm đèn |
| `MC_Hold_Lantern` | Cầm đèn (chỉ thân trên) | từ lúc nhặt tới lúc đặt | Loop | UpperBody | 90 | 0.3s | - |
| `MC_Beckon_Call` | Vẫy gọi | sau khi nhặt đèn | One-shot | UpperBody | 66 | 0.25s | - |
| `MC_Push_Door` | Đẩy cửa lớn | tới cuối hành lang | One-shot | FullBody | 90 | 0.25s | frame 18: cửa bắt đầu mở |
| `MC_Turn_Ask` | Quay nửa người hỏi | hỏi "Bạn sẵn sàng chưa?" | Loop | FullBody | 90 | 0.3s | - |
| `MC_Talk_Point` | Vừa nói vừa chỉ | nhánh "Ý bạn là sao?" | One-shot | UpperBody | 120 | 0.25s | - |
| `MC_Talk_Nape` | Gãi gáy | nhánh "Ý bạn là sao?" | One-shot | UpperBody | 120 | 0.25s | - |
| `MC_Talk_Chin` | Chống cằm | nhánh "Ý bạn là sao?" | One-shot | UpperBody | 120 | 0.25s | - |
| `MC_Talk_Shrug` | Nhún vai | nhánh "Ý bạn là sao?" | One-shot | UpperBody | 120 | 0.25s | - |
| `MC_Take_Hand` | Nắm tay kéo vào | trước cửa phòng | One-shot | UpperBody | 45 | 0.25s | - |
| `MC_Place_Lantern` | Đặt đèn lên bàn | vừa vào phòng | One-shot | FullBody | 75 | 0.25s | frame 36: đèn rời tay |
| `MC_Wave_Farewell` | Vẫy tạm biệt | người chơi không tham gia, hoặc ra cửa | One-shot | FullBody | 60 | 0.25s | - |

## Rảnh tay (9)

| Tên clip | Động tác | Dùng khi | Loại | Layer | Frame | Blend | Event / Seam |
|---|---|---|---|---|---|---|---|
| `MC_Idle_Chin` | Đứng nghĩ | trong phòng và lúc chờ | Loop | FullBody | 90 | 0.3s | - |
| `MC_Idle_Stretch` | Vươn vai | trong phòng và lúc chờ | One-shot | FullBody | 90 | 0.25s | - |
| `MC_Idle_Yawn` | Ngáp | trong phòng và lúc chờ | One-shot | FullBody | 75 | 0.25s | - |
| `MC_Idle_LookAround` | Nhìn quanh | trong phòng và lúc chờ | One-shot | FullBody | 120 | 0.25s | - |
| `MC_Idle_Akimbo` | Chống hông | trong phòng và lúc chờ | Loop | FullBody | 90 | 0.3s | - |
| `MC_Idle_Nape` | Xoa gáy | trong phòng và lúc chờ | One-shot | FullBody | 90 | 0.25s | - |
| `MC_Idle_Mirror` | Đứng trước gương | điểm tuần tra: gương | Loop | FullBody | 90 | 0.3s | - |
| `MC_Idle_Window` | Nhìn mưa ngoài cửa sổ | điểm tuần tra: cửa sổ | Loop | FullBody | 90 | 0.3s | - |
| `MC_Idle_Sit` | Ngồi mép giường | điểm tuần tra: giường | Loop | FullBody | 90 | 0.3s | - |

## Va chạm (4)

| Tên clip | Động tác | Dùng khi | Loại | Layer | Frame | Blend | Event / Seam |
|---|---|---|---|---|---|---|---|
| `MC_Bump_Startle` | Giật mình lùi lại | va lần 1 từ phía trước | One-shot | FullBody | 45 | 0.15s | - |
| `MC_Bump_Behind` | Giật nảy vì va từ sau | va lần 1 từ phía sau | One-shot | FullBody | 45 | 0.1s | - |
| `MC_Bump_Annoyed` | Khó chịu, lắc đầu | va lần 2 | One-shot | FullBody | 80 | 0.25s | - |
| `MC_Bump_Angry` | Quay lưng giận | va lần 3 | Loop | FullBody | 90 | 0.3s | - |

## Chạm vào người (6)

| Tên clip | Động tác | Dùng khi | Loại | Layer | Frame | Blend | Event / Seam |
|---|---|---|---|---|---|---|---|
| `MC_Touch_Head_Shy` | Bị xoa đầu: ngượng | xoa đầu lần 1 | One-shot | FullBody | 75 | 0.25s | - |
| `MC_Touch_Head_Annoyed` | Bị xoa đầu: gạt ra | xoa đầu lần 2 trở đi | One-shot | FullBody | 60 | 0.25s | - |
| `MC_Touch_Shoulder` | Bị vỗ vai | vỗ vai | One-shot | FullBody | 60 | 0.25s | - |
| `MC_Touch_Hand` | Được nắm tay | nắm tay | One-shot | FullBody | 75 | 0.25s | - |
| `MC_Touch_Back` | Bị chọc lưng | chọc lưng từ phía sau | One-shot | FullBody | 45 | 0.1s | - |
| `MC_Show_Item` | Xem đồ người chơi đưa | đưa đồ đang cầm cho xem | One-shot | FullBody | 75 | 0.25s | - |

## Trò chuyện (9)

| Tên clip | Động tác | Dùng khi | Loại | Layer | Frame | Blend | Event / Seam |
|---|---|---|---|---|---|---|---|
| `MC_Talk_Who` | Kể về mình | hỏi "Bạn là ai?" | One-shot | FullBody | 90 | 0.25s | - |
| `MC_Talk_Where` | Chỉ quanh phòng | hỏi "Đây là đâu?" | One-shot | FullBody | 90 | 0.25s | - |
| `MC_Talk_Hint` | Gợi ý | xin gợi ý | One-shot | FullBody | 100 | 0.25s | - |
| `MC_Ask_Player` | Chủ động lại hỏi | mỗi khoảng 35 giây | One-shot | FullBody | 90 | 0.25s | - |
| `MC_Answer_Correct` | Gật đầu đồng tình | trả lời đúng câu đố | One-shot | FullBody | 60 | 0.25s | - |
| `MC_Answer_Wrong` | Lắc đầu | trả lời sai câu đố | One-shot | FullBody | 60 | 0.25s | - |
| `MC_Apology_Accept` | Bỏ qua lỗi | người chơi xin lỗi | One-shot | FullBody | 75 | 0.25s | - |
| `MC_Ignore_Turn` | Hừ, mặc kệ | chọn "Kệ bạn" | One-shot | FullBody | 60 | 0.25s | - |
| `MC_Excuse_Me` | Xin đường | người chơi đứng chắn lối | One-shot | UpperBody | 45 | 0.25s | - |

## Theo tư thế người chơi (4)

| Tên clip | Động tác | Dùng khi | Loại | Layer | Frame | Blend | Event / Seam |
|---|---|---|---|---|---|---|---|
| `MC_React_Crouch` | Cúi nhìn theo | người chơi ngồi cúi gần đó | One-shot | FullBody | 75 | 0.25s | - |
| `MC_React_Lie` | Đứng nhìn xuống | người chơi nằm ra sàn | One-shot | FullBody | 90 | 0.25s | - |
| `MC_React_Jump` | Giật mình vì nhảy | người chơi nhảy gần đó | One-shot | FullBody | 45 | 0.25s | - |
| `MC_Sit_Beside` | Ngồi xuống bên cạnh | người chơi nằm trên giường | Loop | FullBody | 90 | 0.3s | - |

## Tay người chơi (7)

| Tên clip | Động tác | Dùng khi | Loại | Layer | Frame | Blend | Event / Seam |
|---|---|---|---|---|---|---|---|
| `Player_Hold_Item` | Cầm đồ tay phải | đang cầm vật | Loop | UpperBody | 90 | 0.3s | - |
| `Player_Pick_Item` | Nhặt đồ | bấm E vào đồ vật | One-shot | FullBody | 20 | 0.1s | - |
| `Player_Touch_Head` | Xoa đầu | bấm E ở đầu nhân vật | One-shot | FullBody | 36 | 0.1s | - |
| `Player_Touch_Shoulder` | Vỗ vai | bấm E ở vai | One-shot | FullBody | 24 | 0.1s | - |
| `Player_Hold_Hand` | Nắm tay | bấm E ở tay | One-shot | FullBody | 40 | 0.15s | - |
| `Player_Poke_Back` | Chọc lưng | bấm E sau lưng | One-shot | FullBody | 20 | 0.1s | - |
| `Player_Show_Item` | Đưa đồ cho xem | bấm "Đưa cho xem" | One-shot | FullBody | 45 | 0.15s | - |

## Nên làm trước

1. `MC_Reach_Offer`, `MC_Pull_Player`, `MC_Take_Hand`: người xem thấy ngay ở đầu truyện.
2. `MC_Bump_Startle`, `MC_Bump_Annoyed`, `MC_Touch_Head_Shy`: tương tác được thử nhiều nhất.
3. `MC_Pick_Lantern`, `MC_Place_Lantern`, `MC_Push_Door`: có mốc frame gắn đạo cụ.
4. Nhóm Rảnh tay.
